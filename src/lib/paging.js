'use strict';
function pageParams(q, { def = 20, max = 100 } = {}) {
  const page = Math.max(1, parseInt(q.page, 10) || 1);
  const pageSize = Math.min(max, Math.max(1, parseInt(q.pageSize, 10) || def));
  return { page, pageSize, offset: (page - 1) * pageSize };
}
module.exports = { pageParams };
