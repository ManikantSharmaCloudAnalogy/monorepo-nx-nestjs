"use client";

import Link from "next/link";
import { Suspense, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { useGetCurrentUserQuery } from "@/store/api/auth.api";
import {
  useGetAdminPosterQuestionsQuery,
  useUpdatePosterQuestionVisibilityMutation,
  useUpsertPosterQuestionAnswerMutation,
  type AdminPosterQuestion,
} from "@/store/api/poster-question.api";

const formatDate = (date: string) =>
  new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
  }).format(new Date(date));

export default function DashboardQuestionsPage() {
  return (
    <Suspense
      fallback={
        <main className="min-h-[calc(100vh-4rem)] px-5 py-10 text-sm text-zinc-500">
          Loading questions…
        </main>
      }
    >
      <AdminQuestions />
    </Suspense>
  );
}

function AdminQuestions() {
  const isHydrated = useSyncExternalStore(() => () => {}, () => true, () => false);
  const { data: user, isLoading: checkingAccount } = useGetCurrentUserQuery(
    undefined,
    { skip: !isHydrated },
  );
  const isAdmin =
    user?.role === "ADMIN" &&
    user.email?.toLowerCase().endsWith("@cloudanalogy.com");
  const [page, setPage] = useState(1);
  const [answeringId, setAnsweringId] = useState<string | null>(null);
  const [answerText, setAnswerText] = useState("");
  const { data, isLoading, isFetching, isError, refetch } =
    useGetAdminPosterQuestionsQuery(
      { page, limit: 20 },
      { skip: !isAdmin, pollingInterval: 15000, refetchOnFocus: true },
    );
  const [upsertAnswer, { isLoading: isSaving }] =
    useUpsertPosterQuestionAnswerMutation();
  const [updateVisibility, { isLoading: isUpdatingVisibility }] =
    useUpdatePosterQuestionVisibilityMutation();

  const saveAnswer = async (item: AdminPosterQuestion) => {
    const text = answerText.trim();
    if (!text) {
      toast.error("Enter an answer first.");
      return;
    }
    try {
      await upsertAnswer({ posterId: item.posterId, questionId: item.id, text }).unwrap();
      setAnsweringId(null);
      setAnswerText("");
      toast.success("Answer saved.");
    } catch {
      toast.error("The answer could not be saved.");
    }
  };

  const toggleVisibility = async (item: AdminPosterQuestion) => {
    try {
      await updateVisibility({
        questionId: item.id,
        isVisible: !item.isVisible,
      }).unwrap();
      toast.success(item.isVisible ? "Question hidden." : "Question made visible.");
    } catch {
      toast.error("Question visibility could not be updated.");
    }
  };

  if (!isHydrated || checkingAccount) {
    return (
      <main className="min-h-[calc(100vh-4rem)] px-5 py-10 text-sm text-zinc-500">
        Checking account access…
      </main>
    );
  }

  if (!isAdmin) {
    return (
      <main className="flex min-h-[calc(100vh-4rem)] flex-col items-center justify-center px-5 text-center">
        <h1 className="text-xl font-semibold">Admin access required</h1>
        <Link href="/posters" className="mt-5 bg-zinc-950 px-4 py-2.5 text-sm font-semibold text-white">
          Back to posters
        </Link>
      </main>
    );
  }

  const questions = data?.questions ?? [];
  const pagination = data?.pagination;

  return (
    <main className="min-h-[calc(100vh-4rem)] bg-white text-zinc-950">
      <section className="mx-auto max-w-[1600px] px-4 py-7 sm:px-6 lg:px-8">
        <div className="flex items-end justify-between gap-4 border-b border-zinc-200 pb-5">
          <div>
            <p className="text-xs font-semibold uppercase text-zinc-500">Store management</p>
            <h1 className="mt-1 text-2xl font-semibold">Poster questions</h1>
          </div>
          <div className="text-sm text-zinc-500">
            {pagination ? `${pagination.total} questions` : "Loading questions"}
            {isFetching && !isLoading ? " · Updating…" : ""}
          </div>
        </div>

        <div className="mt-5 divide-y divide-zinc-200 border-y border-zinc-200">
          {isLoading ? (
            <p className="py-12 text-center text-sm text-zinc-500">Loading questions…</p>
          ) : isError ? (
            <div className="py-12 text-center">
              <p className="text-sm text-red-700">Questions could not be loaded.</p>
              <button type="button" onClick={() => void refetch()} className="mt-3 h-9 border border-zinc-200 px-3 text-sm">
                Try again
              </button>
            </div>
          ) : questions.length === 0 ? (
            <p className="py-12 text-center text-sm text-zinc-500">No questions yet.</p>
          ) : (
            questions.map((item) => (
              <article key={item.id} className="py-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <Link href={`/posters/${item.posterId}`} className="text-xs font-medium text-zinc-500 underline">
                      {item.posterTitle}
                    </Link>
                    <p className="mt-1 font-medium">{item.question}</p>
                    <p className="mt-1 text-xs text-zinc-500">
                      {item.askedBy} · {item.askedByEmail ?? "No email"} · {formatDate(item.createdAt)}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={isUpdatingVisibility}
                    onClick={() => void toggleVisibility(item)}
                    className="h-8 border border-zinc-200 px-3 text-xs font-medium disabled:opacity-50"
                  >
                    {item.isVisible ? "Hide" : "Show"}
                  </button>
                </div>

                {answeringId === item.id ? (
                  <div className="mt-3 max-w-2xl">
                    <textarea
                      value={answerText}
                      onChange={(event) => setAnswerText(event.target.value)}
                      rows={3}
                      maxLength={1000}
                      className="w-full border border-zinc-200 px-3 py-2 text-sm"
                      aria-label="Reply"
                    />
                    <div className="mt-2 flex gap-2">
                      <button type="button" disabled={isSaving} onClick={() => void saveAnswer(item)} className="h-8 bg-zinc-950 px-3 text-xs font-medium text-white">
                        {isSaving ? "Saving…" : "Save answer"}
                      </button>
                      <button type="button" onClick={() => { setAnsweringId(null); setAnswerText(""); }} className="h-8 border border-zinc-200 px-3 text-xs">
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => { setAnsweringId(item.id); setAnswerText(item.answer?.text ?? ""); }}
                    className="mt-3 h-8 border border-zinc-200 px-3 text-xs font-medium"
                  >
                    {item.answer ? "Edit answer" : "Answer question"}
                  </button>
                )}

                {item.answer && (
                  <div className="mt-3 max-w-2xl bg-zinc-50 px-4 py-3">
                    <p className="text-xs font-bold text-zinc-500">reply</p>
                    <p className="mt-1 text-sm whitespace-pre-line">{item.answer.text}</p>
                  </div>
                )}
              </article>
            ))
          )}
        </div>

        {pagination && pagination.totalPages > 1 && (
          <div className="flex items-center justify-between gap-3 py-4 text-sm">
            <span className="text-zinc-500">Page {pagination.page} of {pagination.totalPages}</span>
            <div className="flex gap-2">
              <button type="button" disabled={pagination.page <= 1} onClick={() => setPage((current) => current - 1)} className="h-9 border border-zinc-200 px-3 disabled:opacity-40">Previous</button>
              <button type="button" disabled={pagination.page >= pagination.totalPages} onClick={() => setPage((current) => current + 1)} className="h-9 border border-zinc-200 px-3 disabled:opacity-40">Next</button>
            </div>
          </div>
        )}
      </section>
    </main>
  );
}
