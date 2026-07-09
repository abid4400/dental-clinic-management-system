/**
 * Shared pagination for list pages.
 *
 *   const { page, limit, skip } = parsePage(req.query, 15);
 *   const [items, total] = await Promise.all([Model.find(q).skip(skip).limit(limit), Model.countDocuments(q)]);
 *   res.render('...', { items, pagination: buildPagination(page, limit, total, req) });
 */
function parsePage(query, defaultLimit = 15) {
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(query.limit, 10) || defaultLimit));
  return { page, limit, skip: (page - 1) * limit };
}

function buildPagination(page, limit, total, req) {
  const totalPages = Math.max(1, Math.ceil(total / limit));
  // Preserve current filters/search in page links.
  const params = new URLSearchParams(req.query);
  const linkTo = (p) => {
    params.set('page', String(p));
    return `${req.path}?${params.toString()}`;
  };
  return {
    page,
    limit,
    total,
    totalPages,
    hasPrev: page > 1,
    hasNext: page < totalPages,
    prevUrl: page > 1 ? linkTo(page - 1) : null,
    nextUrl: page < totalPages ? linkTo(page + 1) : null,
    linkTo,
  };
}

module.exports = { parsePage, buildPagination };
