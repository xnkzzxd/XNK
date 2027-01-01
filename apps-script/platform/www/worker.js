// www.xnkcoach.id → https://xnkcoach.id, same path (Worker xnkcoach-www, deployed by .github/workflows/xnkcoach.yml).
export default {
  fetch(req) {
    const u = new URL(req.url);
    return Response.redirect('https://xnkcoach.id' + u.pathname + u.search, 301);
  },
};
