export default {
  fetch(request: Request): Response {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/")) {
      return Response.json({ error: "NOT_IMPLEMENTED" }, { status: 501 });
    }
    return new Response("Not found", { status: 404 });
  },
};
