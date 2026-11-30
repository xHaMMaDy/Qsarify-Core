import { NextRequest, NextResponse } from 'next/server';
import { getFlaskUrl, getFlaskHeaders, forwardSetCookie } from '@/lib/flask-proxy';

// Proxy endpoint to forward session update requests from Next.js frontend to Flask backend

export async function POST(request: NextRequest) {
  try {
    const headers = await getFlaskHeaders(request, 'application/json')
    const body = await request.text();

    const flaskResponse = await fetch(getFlaskUrl('/api/training/update-session-data'), {
      method: 'POST',
      headers,
      body,
    });

    const responseBody = await flaskResponse.text();
    const response = new NextResponse(responseBody, { status: flaskResponse.status });
    response.headers.set('Content-Type', flaskResponse.headers.get('content-type') || 'application/json');
    forwardSetCookie(flaskResponse, response);

    return response;
  } catch (error) {
    console.error('Error proxying update-session-data:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}