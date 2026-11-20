import handler from '../dist/apps/api/main.js';

export default function vercelHandler(req, res) {
  if (req.url) {
    const requestUrl = new URL(req.url, 'http://vercel.local');
    const rewrittenPath = requestUrl.searchParams.get('__path');

    if (rewrittenPath !== null) {
      requestUrl.searchParams.delete('__path');
      requestUrl.searchParams.delete('apiPath');
      req.url = `/api/${rewrittenPath}${requestUrl.searchParams.size ? `?${requestUrl.searchParams}` : ''}`;
    }
  }

  return handler(req, res);
}
