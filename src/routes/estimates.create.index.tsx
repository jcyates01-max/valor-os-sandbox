import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/estimates/create/")({
  beforeLoad: () => {
    throw redirect({ to: "/estimates/create/setup" });
  },
});
