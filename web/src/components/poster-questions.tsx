"use client";

import Link from "next/link";
import { useState } from "react";
import { useSelector } from "react-redux";
import { toast } from "sonner";
import type { RootState } from "@/store/slices";
import {
  useCreatePosterQuestionMutation,
  useDeletePosterQuestionAnswerMutation,
  useGetPosterQuestionsQuery,
  useUpsertPosterQuestionAnswerMutation,
  type PosterQuestion,
} from "@/store/api/poster-question.api";

const formatDate = (date: string) =>
  new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeZone: "UTC",
  }).format(new Date(date));

export default function PosterQuestions({ posterId }: { posterId: string }) {
  const user = useSelector((state: RootState) => state.auth.user);
  const isAdmin = user?.role === "ADMIN";
  const [page, setPage] = useState(1);
  const [question, setQuestion] = useState("");
  const [answeringId, setAnsweringId] = useState<string | null>(null);
  const [answerText, setAnswerText] = useState("");

  const { data, isLoading, isFetching, isError, refetch } =
    useGetPosterQuestionsQuery({
    posterId,
    page,
    limit: 10,
    },
    {
      skip: !posterId,
      pollingInterval: 15000,
      refetchOnMountOrArgChange: true,
      refetchOnFocus: true,
    },
  );
  const [createQuestion, { isLoading: isCreating }] =
    useCreatePosterQuestionMutation();
  const [upsertAnswer, { isLoading: isSavingAnswer }] =
    useUpsertPosterQuestionAnswerMutation();
  const [deleteAnswer, { isLoading: isDeletingAnswer }] =
    useDeletePosterQuestionAnswerMutation();

  const submitQuestion = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = question.trim();
    if (trimmed.length < 3) {
      toast.error("Your question must contain at least 3 characters.");
      return;
    }
    if (trimmed.length > 500) {
      toast.error("Your question must contain at most 500 characters.");
      return;
    }

    try {
      await createQuestion({ posterId, question: trimmed }).unwrap();
      setQuestion("");
      setPage(1);
      toast.success("Your question has been posted.");
    } catch {
      toast.error("Your question could not be posted.");
    }
  };

  const openAnswerForm = (item: PosterQuestion) => {
    setAnsweringId(item.id);
    setAnswerText(item.answer?.text ?? "");
  };

  const saveAnswer = async (questionId: string) => {
    const trimmed = answerText.trim();
    if (!trimmed) {
      toast.error("Enter reply  first.");
      return;
    }
    if (trimmed.length > 1000) {
      toast.error("The reply  must contain at most 1000 characters.");
      return;
    }

    try {
      await upsertAnswer({ posterId, questionId, text: trimmed }).unwrap();
      setAnsweringId(null);
      setAnswerText("");
      toast.success("reply  saved.");
    } catch {
      toast.error("The reply  could not be saved.");
    }
  };

  const removeAnswer = async (questionId: string) => {
    try {
      await deleteAnswer({ posterId, questionId }).unwrap();
      setAnsweringId(null);
      setAnswerText("");
      toast.success("reply  removed.");
    } catch {
      toast.error("The reply could not be removed.");
    }
  };

  const questions = data?.questions ?? [];
  const pagination = data?.pagination;

  return (
    <section
      id="questions"
      className="mt-12 scroll-mt-24 rounded-lg border border-border bg-card p-5 shadow-sm sm:p-7 lg:mt-16 lg:p-8"
    >
      <div className="flex items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold">Q&A</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Ask about this poster 
          </p>
        </div>
        {isFetching && (
          <span className="text-xs text-muted-foreground">Updating…</span>
        )}
      </div>

      {user ? (
        <form onSubmit={submitQuestion} className="mt-6">
          <label htmlFor="poster-question" className="text-sm font-medium">
            Ask a question
          </label>
          <textarea
            id="poster-question"
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            rows={3}
            maxLength={500}
            placeholder="Do you have a question about size, material, or delivery?"
            className="mt-2 w-full resize-y rounded-md border border-border bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring"
          />
          <div className="mt-2 flex items-center justify-between gap-3">
            <span className="text-xs text-muted-foreground">
              {question.trim().length}/500
            </span>
            <button
              type="submit"
              disabled={isCreating}
              className="h-9 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground disabled:opacity-50"
            >
              {isCreating ? "Posting…" : "Post question"}
            </button>
          </div>
        </form>
      ) : (
        <div className="mt-6 rounded-md border border-border bg-background p-4 text-sm">
          <span className="text-muted-foreground">Sign in to ask a question.</span>{" "}
          <Link href="/login" className="font-semibold underline underline-offset-4">
            Sign in
          </Link>
        </div>
      )}

      <div className="mt-6 divide-y divide-border border-y border-border">
        {isLoading ? (
          <div className="py-8 text-sm text-muted-foreground">Loading questions…</div>
        ) : isError ? (
          <div className="py-8 text-center">
            <p className="text-sm text-destructive">Questions could not be loaded.</p>
            <button
              type="button"
              onClick={() => void refetch()}
              className="mt-3 h-9 rounded-md border border-border px-3 text-sm"
            >
              Try again
            </button>
          </div>
        ) : questions.length === 0 ? (
          <div className="py-10 text-center">
            <p className="font-medium">No questions yet</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Be the first to ask about this poster.
            </p>
          </div>
        ) : (
          questions.map((item) => (
            <article key={item.id} className="py-5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold">{item.question}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {item.askedBy || "Customer"} · {formatDate(item.createdAt)}
                  </p>
                </div>
              </div>

              {item.answer ? (
                <div className="mt-3 rounded-md bg-muted/60 px-4 py-3">
                  <p className="text-xs font-bold text-muted-foreground">
                    reply
                  </p>
                  <p className="mt-1 whitespace-pre-line text-sm leading-6">
                    {item.answer.text}
                  </p>
                  <time
                    dateTime={item.answer.answeredAt}
                    className="mt-2 block text-xs text-muted-foreground"
                  >
                    {formatDate(item.answer.answeredAt)}
                  </time>
                </div>
              ) : (
                <p className="mt-3 text-sm text-muted-foreground">awaiting answer</p>
              )}

              {isAdmin && (
                <div className="mt-3">
                  {answeringId === item.id ? (
                    <div>
                      <textarea
                        value={answerText}
                        onChange={(event) => setAnswerText(event.target.value)}
                        rows={3}
                        maxLength={1000}
                        className="w-full resize-y rounded-md border border-border bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring"
                        aria-label="Reply"
                      />
                      <div className="mt-2 flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={isSavingAnswer}
                          onClick={() => void saveAnswer(item.id)}
                          className="h-8 rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground disabled:opacity-50"
                        >
                          {isSavingAnswer ? "Saving…" : "Save reply"}
                        </button>
                        {item.answer && (
                          <button
                            type="button"
                            disabled={isDeletingAnswer}
                            onClick={() => void removeAnswer(item.id)}
                            className="h-8 rounded-md border border-destructive/40 px-3 text-xs font-medium text-destructive disabled:opacity-50"
                          >
                            Remove reply
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setAnsweringId(null);
                            setAnswerText("");
                          }}
                          className="h-8 rounded-md border border-border px-3 text-xs font-medium"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => openAnswerForm(item)}
                      className="h-8 rounded-md border border-border px-3 text-xs font-medium hover:bg-muted"
                    >
                      {item.answer ? "Edit reply" : "reply to question"}
                    </button>
                  )}
                </div>
              )}
            </article>
          ))
        )}
      </div>

      {pagination && pagination.totalPages > 1 && (
        <nav
          aria-label="Question pages"
          className="mt-5 flex items-center justify-between gap-3"
        >
          <span className="text-sm text-muted-foreground">
            Page {pagination.page} of {pagination.totalPages}
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={pagination.page <= 1}
              onClick={() => setPage((current) => Math.max(1, current - 1))}
              className="h-9 rounded-md border border-border px-3 text-sm disabled:opacity-40"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={pagination.page >= pagination.totalPages}
              onClick={() => setPage((current) => current + 1)}
              className="h-9 rounded-md border border-border px-3 text-sm disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </nav>
      )}
    </section>
  );
}
