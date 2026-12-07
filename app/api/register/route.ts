
import { NextRequest, NextResponse } from "next/server";
import prisma from "../../lib/prisma";
import bcrypt from "bcrypt";
import { rateLimitMiddleware, securityHeadersMiddleware, logSecurityEvent } from "../../lib/security";
import { validateJSONInput } from "../../lib/input-validation";
import { randomBytes } from "node:crypto";
import { normalizeEmail, sameEmail } from "@/modules/identity/domain/email";
import { prismaUserLookup } from "@/modules/identity/adapters/prismaUserLookup";
import { usernameBase, usernameWithSuffix } from "@/modules/identity/domain/username";
import { isUniqueViolation } from "@/modules/identity/adapters/prismaErrors";

const DUPLICATE_EMAIL_MESSAGE = "An account with this email already exists";
const MAX_USERNAME_ATTEMPTS = 3;

function duplicateEmailResponse() {
  return securityHeadersMiddleware(
    NextResponse.json({ message: DUPLICATE_EMAIL_MESSAGE }, { status: 409 })
  );
}

export async function POST(req: Request) {
  // Convert Request to NextRequest for security middleware
  const nextReq = req as NextRequest;
  
  try {
    
    // Apply rate limiting (stricter for registration)
    const rateLimitResponse = rateLimitMiddleware(nextReq, true);
    if (rateLimitResponse) {
      return securityHeadersMiddleware(rateLimitResponse);
    }

    const requestData = await req.json();

    // Validate input data
    const validation = validateJSONInput(requestData);
    if (!validation.valid) {
      logSecurityEvent('INVALID_REGISTRATION_DATA', { 
        error: validation.error,
        dataSize: JSON.stringify(requestData).length 
      }, nextReq);
      
      const errorResponse = NextResponse.json({ message: validation.error }, { status: 400 });
      return securityHeadersMiddleware(errorResponse);
    }

    const { name, email: rawEmail, password } = requestData ?? {};

    // Enhanced validation
    if (
      typeof name !== "string" || !name ||
      typeof rawEmail !== "string" || !rawEmail ||
      typeof password !== "string" || !password
    ) {
      const errorResponse = NextResponse.json({ message: "Missing fields" }, { status: 400 });
      return securityHeadersMiddleware(errorResponse);
    }

    // Validate name length and content
    if (name.length < 2 || name.length > 50) {
      const errorResponse = NextResponse.json({ message: "Name must be between 2 and 50 characters" }, { status: 400 });
      return securityHeadersMiddleware(errorResponse);
    }

    const email = normalizeEmail(rawEmail);

    // Validate email format
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      const errorResponse = NextResponse.json({ message: "Invalid email format" }, { status: 400 });
      return securityHeadersMiddleware(errorResponse);
    }

    // Validate password strength
    const passwordRequirements = [
      { regex: /.{8,}/, text: "At least 8 characters" },
      { regex: /[0-9]/, text: "Contain at least one number" },
      { regex: /[A-Z]/, text: "Contain at least one uppercase letter" },
      { regex: /[a-z]/, text: "Contain at least one lowercase letter" },
      { regex: /[^A-Za-z0-9]/, text: "Contain at least one special character" },
    ];

    const failedRequirements = passwordRequirements.filter(req => !req.regex.test(password));
    if (failedRequirements.length > 0) {
      const errorResponse = NextResponse.json({ 
        message: `Password requirements not met: ${failedRequirements.map(req => req.text).join(', ')}` 
      }, { status: 400 });
      return securityHeadersMiddleware(errorResponse);
    }

    // Check for existing user, including legacy accounts stored in mixed case ("Foo@x.com").
    // If this lookup fails we land in the catch below and never create an account.
    const candidates = await prismaUserLookup.findUsersByEmailIgnoringCase(email);
    const exist = candidates.some(candidate => sameEmail(candidate.email, email));

    if (exist) {
      logSecurityEvent('DUPLICATE_REGISTRATION_ATTEMPT', { email }, nextReq);
      return duplicateEmailResponse();
    }

    // Hash password with stronger salt rounds
    const hashedPassword = await bcrypt.hash(password, 12);

    // Create user. The username comes from the email's local part, which other
    // users may share (a@gmail.com vs a@yahoo.com), so retry with a random suffix.
    const base = usernameBase(email);
    const createWithUsername = (username: string) =>
      prisma.user.create({
        data: {
          name: name.trim(),
          email,
          password: hashedPassword,
          username,
        },
      });

    let user: Awaited<ReturnType<typeof createWithUsername>> | undefined;
    for (let attempt = 0; attempt < MAX_USERNAME_ATTEMPTS && !user; attempt++) {
      const username = attempt === 0 ? base : usernameWithSuffix(base, randomBytes(3).toString("hex"));
      try {
        user = await createWithUsername(username);
      } catch (error) {
        if (!isUniqueViolation(error, "username") || isUniqueViolation(error, "email")) throw error;
      }
    }
    if (!user) throw new Error("No free username after retries");

    // Log successful registration
    logSecurityEvent('SUCCESSFUL_REGISTRATION', { 
      userId: user.id, 
      email: user.email 
    }, nextReq);

    // Remove password from response
    const userWithoutPassword = {
      id: user.id,
      name: user.name,
      email: user.email,
      username: user.username
    };

    const successResponse = NextResponse.json(userWithoutPassword);
    return securityHeadersMiddleware(successResponse);

  } catch (error: unknown) {
    // A concurrent sign-up with the same email can still hit the unique index.
    if (isUniqueViolation(error, "email")) {
      return duplicateEmailResponse();
    }
    console.error('Registration error:', error);
    logSecurityEvent('REGISTRATION_ERROR', { 
      error: error instanceof Error ? error.message : 'Unknown error' 
    }, nextReq);
    
    const errorResponse = NextResponse.json({ message: "Something went wrong" }, { status: 500 });
    return securityHeadersMiddleware(errorResponse);
  }
}
