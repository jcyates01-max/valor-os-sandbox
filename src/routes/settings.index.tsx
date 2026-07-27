import { createFileRoute, Navigate } from "@tanstack/react-router";

export const Route = createFileRoute("/settings/")({
  head: () => ({
    meta: [
      { title: "Settings — Valor Estimator" },
      { name: "description", content: "Business settings for Valor Estimator." },
    ],
  }),
  component: () => <Navigate to="/settings/vendors" replace />,
});
