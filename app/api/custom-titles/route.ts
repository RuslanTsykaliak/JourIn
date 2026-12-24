import { getServerSession } from "next-auth/next";
import { authOptions } from "@/app/auth/lib/auth";
import { NextRequest, NextResponse } from "next/server";
import { CustomTitles } from "@/app/types";
import prisma from "@/app/lib/prisma";
import { isMoved, isTemplateQuestionId, keepTemplateQuestions, ownQuestionIds, questionsFromLegacy, type Question } from "@/modules/reflection/domain/question";
import { keepFocuses } from "@/modules/reflection/domain/focus";
import { templatesStillMissing } from '@/modules/reflection/adapters/prismaQuestionStore';

export async function GET() {
  
  const session = await getServerSession(authOptions);

  if (!session || !session.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const user = await prisma.user.findUnique({
      where: {
        id: session.user.id,
      },
      select: {
        customTitles: true,
        additionalFields: true,
      },
    });

    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    return NextResponse.json({ 
      customTitles: user.customTitles || null,
      additionalFields: user.additionalFields || []
    });
  } catch (error) {
    console.error("Error fetching custom titles:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  
  const session = await getServerSession(authOptions);

  if (!session || !session.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { customTitles, additionalFields } = await req.json();

    if (!customTitles || typeof customTitles !== 'object') {
      return NextResponse.json({ error: "Invalid custom titles data" }, { status: 400 });
    }

    // Tabs opened before the questions route (US054) keep posting here, so the new questions list is written
    // in the same update. They know nothing about focuses: the stored ones are kept, by question id (US055).
    // Template questions are kept as stored when the request doesn't have them (US057).
    // Without a list in the request, the stored Own Questions are kept.
    const stored = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { questions: true, additionalFields: true, templatesAdded: true },
    });
    const storedQuestions = isMoved(stored?.questions) ? stored.questions : [];
    let ownIds: unknown = additionalFields;
    if (!Array.isArray(additionalFields)) {
      ownIds = storedQuestions.length > 0 ? ownQuestionIds(storedQuestions).filter(id => !isTemplateQuestionId(id)) : stored?.additionalFields;
    }

    const questions = keepTemplateQuestions(storedQuestions, questionsFromLegacy(customTitles, ownIds));

    const updateData: {
      customTitles: CustomTitles;
      additionalFields?: string[];
      questions: { set: Question[] };
      templatesAdded?: null;
    } = {
      customTitles: customTitles as CustomTitles,
      questions: { set: keepFocuses(questions, storedQuestions) },
      ...(!stored?.templatesAdded && templatesStillMissing),
    };

    if (additionalFields && Array.isArray(additionalFields)) {
      updateData.additionalFields = additionalFields;
    }

    const updatedUser = await prisma.user.update({
      where: {
        id: session.user.id,
      },
      data: updateData,
      select: {
        id: true,
        customTitles: true,
        additionalFields: true,
      },
    });

    return NextResponse.json({ 
      message: "Custom titles saved successfully",
      customTitles: updatedUser.customTitles,
      additionalFields: updatedUser.additionalFields
    });
  } catch (error: unknown) {
    console.error("Error saving custom titles:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
