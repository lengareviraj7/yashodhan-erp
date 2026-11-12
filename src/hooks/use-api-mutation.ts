"use client";

import { useCallback, useEffect, useRef, useState } from "react";

interface MutationOptions<TResult> {
  onSuccess?: (data: TResult) => void;
  onError?: (message: string) => void;
}

export function useApiMutation<TInput, TResult>(
  url: string,
  method: "POST" | "PUT" | "PATCH" | "DELETE" = "POST",
  options?: MutationOptions<TResult>
) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const optionsRef = useRef(options);

  useEffect(() => {
    optionsRef.current = options;
  }, [options]);

  const mutate = useCallback(
    async (payload: TInput): Promise<TResult | null> => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(url, {
          method,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const data = await res.json();
        if (!res.ok) {
          const msg = data.error || "Request failed";
          setError(msg);
          optionsRef.current?.onError?.(msg);
          return null;
        }
        optionsRef.current?.onSuccess?.(data as TResult);
        return data as TResult;
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : "Network request failed";
        setError(msg);
        optionsRef.current?.onError?.(msg);
        return null;
      } finally {
        setLoading(false);
      }
    },
    [url, method]
  );

  return { mutate, loading, error };
}
