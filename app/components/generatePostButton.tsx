"use client";

import React from 'react';

interface GeneratePostButtonProps {
  onClick: () => void;
  disabled: boolean;
  /** Guests are told before they click that jourIn AI needs a sign-in. */
  signedIn: boolean;
}

/** The one button after the last question: saves the reflection, builds the prompt and writes the post. */
export default function GeneratePostButton({ onClick, disabled, signedIn }: GeneratePostButtonProps) {
  return (
    <div className="w-full">
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        className="w-full flex justify-center py-2 xs:py-3 sm:py-4 md:py-5 px-3 xs:px-4 sm:px-5 md:px-6 border border-transparent rounded-md shadow-sm text-base xs:text-lg sm:text-xl md:text-2xl font-medium text-white bg-green-600 hover:bg-green-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-green-500 disabled:bg-gray-500 disabled:cursor-not-allowed"
      >
        Generate Post
      </button>
      <p className="mt-2 text-base text-gray-300">
        For professional stories you want to share. AI turns your reflection into a post.
      </p>
      {!signedIn && (
        <a href="/auth" className="mt-1 inline-block text-base text-blue-400 hover:underline">
          Sign in to get your post written here
        </a>
      )}
    </div>
  );
}
