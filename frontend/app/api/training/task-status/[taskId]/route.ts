import { NextRequest, NextResponse } from 'next/server';
import { getFlaskUrl, getFlaskHeaders, forwardSetCookie } from '@/lib/flask-proxy';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ taskId: string }> }
) {
  try {
    const { taskId } = await params;
    
    const headers = await getFlaskHeaders(request, 'application/json')
    const flaskResponse = await fetch(getFlaskUrl(`/task-status/${taskId}`), {
      method: 'GET',
      headers,
    });

    if (!flaskResponse.ok) {
      return NextResponse.json(
        { error: 'Failed to get task status' },
        { status: flaskResponse.status }
      );
    }

    const data = await flaskResponse.json();
    const response = NextResponse.json(data);
    forwardSetCookie(flaskResponse, response);
    
    return response;
  } catch (error) {
    console.error('Error getting task status:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}