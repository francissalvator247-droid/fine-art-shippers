import { createStart, createCsrfMiddleware, createMiddleware } from "@tanstack/react-start";

import { renderErrorPage } from "./lib/error-page";
import { isClientSupabaseConfigured } from "./lib/mock-data";

const errorMiddleware = createMiddleware().server(async ({ next }) => {
  try {
    return await next();
  } catch (error) {
    if (error != null && typeof error === "object" && "statusCode" in error) {
      throw error;
    }
    console.error(error);
    return new Response(renderErrorPage(), {
      status: 500,
      headers: { "content-type": "text/html; charset=utf-8" },
    });
  }
});

// Start installs this automatically when src/start.ts is absent; defining the
// file opts out, so re-add it explicitly to keep server functions protected
// from cross-site requests.
const csrfMiddleware = createCsrfMiddleware({
  filter: (ctx) => ctx.handlerType === "serverFn",
});

// Guard attachSupabaseAuth so client-side serverFn calls do not throw when
// Supabase env vars are not configured in this environment.
const safeAttachSupabaseAuth = createMiddleware({ type: "function" }).client(async ({ next }) => {
  if (!isClientSupabaseConfigured()) {
    return next({ headers: {} });
  }
  const { supabase } = await import("@/integrations/supabase/client");
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  return next({
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
});

const attachmentsMiddleware = createMiddleware().server(async ({ request, next }) => {
  const url = new URL(request.url);
  if (url.pathname.startsWith("/api/attachments")) {
    const { handleAttachmentsRequest } = await import("./lib/attachments.server");
    const response = await handleAttachmentsRequest(request);
    if (response) return response;
  }
  return next();
});

// requestMiddleware runs on every request; functionMiddleware only on server functions, where
// client sendContext is unvalidated input. Append to these arrays, never replace them.
export const startInstance = createStart(() => ({
  functionMiddleware: [safeAttachSupabaseAuth],
  requestMiddleware: [errorMiddleware, attachmentsMiddleware, csrfMiddleware],
}));
