import { NextRequest, NextResponse } from 'next/server';

export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData();
    // The client is using 'model' as the field name, not 'pklFile'
    const pklFile = formData.get('model') as File;
    
    if (!pklFile) {
      return NextResponse.json(
        { error: 'No model file provided' },
        { status: 400 }
      );
    }

    return NextResponse.json(
      {
        error: 'User-uploaded pickle models are disabled on this deployment for security reasons.',
        code: 'untrusted_model_upload_disabled',
      },
      { status: 503 },
    );
  } catch (error) {
    console.error('Error loading model:', error);
    return NextResponse.json(
      { error: 'Failed to load model' },
      { status: 500 }
    );
  }
}
