"use client";

import React, { useEffect } from "react";

export default function GlobalError({
  error,
  retry,
  reset,
}: {
  error: unknown;
  retry?: () => void;
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[VastraFlow Global Error]", error);
  }, [error]);

  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: "#f5f8fc",
          color: "#0f172a",
          fontFamily: "system-ui, -apple-system, sans-serif",
          padding: "24px",
        }}
      >
        <title>VastraFlow ERP — Critical Error</title>
        <div
          style={{
            width: "100%",
            maxWidth: "420px",
            borderRadius: "12px",
            border: "1px solid #fecaca",
            backgroundColor: "#ffffff",
            padding: "24px",
            textAlign: "center",
            boxShadow: "0 1px 3px rgba(15, 23, 42, 0.06)",
          }}
        >
          <h2
            style={{
              margin: "0 0 8px",
              fontSize: "18px",
              fontWeight: 600,
              color: "#b91c1c",
            }}
          >
            VastraFlow ERP Error
          </h2>
          <p
            style={{
              margin: "0 0 18px",
              fontSize: "14px",
              color: "#475569",
              lineHeight: 1.5,
            }}
          >
            A critical application error occurred. Please reload the page to continue.
          </p>
          <button
            type="button"
            onClick={() => (retry ? retry() : reset())}
            style={{
              height: "40px",
              padding: "0 18px",
              borderRadius: "8px",
              border: "none",
              backgroundColor: "#0284c7",
              color: "#ffffff",
              fontSize: "14px",
              fontWeight: 500,
              cursor: "pointer",
            }}
          >
            Reload Application
          </button>
        </div>
      </body>
    </html>
  );
}
