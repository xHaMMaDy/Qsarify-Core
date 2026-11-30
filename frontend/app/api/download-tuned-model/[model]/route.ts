import { NextRequest, NextResponse } from 'next/server';
import { getFlaskUrl, getFlaskHeaders } from '@/lib/flask-proxy';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ model: string }> }
) {
  try {
    const { model } = await params;
    
    const headers = await getFlaskHeaders(request);
    const flaskResponse = await fetch(getFlaskUrl(`/download-tuned-model?model_name=${model}`), {
      method: 'GET',
      headers,
    });

    if (!flaskResponse.ok) {
      const details = await flaskResponse.text().catch(() => '');
      return NextResponse.json(
        { error: 'Failed to download tuned model from Flask backend', details },
        { status: flaskResponse.status }
      );
    }

    const fileBuffer = await flaskResponse.arrayBuffer();
    const response = new NextResponse(fileBuffer);
    response.headers.set('Content-Type', 'application/octet-stream');
    response.headers.set('Content-Disposition', `attachment; filename="tuned_model_${model}.pkl"`);
    
    return response;
  } catch (error) {
    console.error('Error downloading tuned model:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}