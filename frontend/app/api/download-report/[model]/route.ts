import { NextRequest, NextResponse } from 'next/server'
import { getFlaskUrl, getFlaskHeaders, forwardSetCookie } from '@/lib/flask-proxy'

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ model: string }> }
) {
  try {
    const { model } = await params
    
    const headers = await getFlaskHeaders(request)
    const flaskResponse = await fetch(getFlaskUrl(`/download-base-report?model_name=${model}`), {
      method: 'GET',
      headers,
    })

    if (!flaskResponse.ok) {
      const details = await flaskResponse.text().catch(() => '')
      return NextResponse.json(
        { error: 'Failed to download report from Flask backend', details },
        { status: flaskResponse.status }
      )
    }

    const fileBuffer = await flaskResponse.arrayBuffer()
    const response = new NextResponse(fileBuffer)
    response.headers.set('Content-Type', flaskResponse.headers.get('content-type') || 'text/html')
    response.headers.set('Content-Disposition',
      flaskResponse.headers.get('content-disposition') || `attachment; filename="${model}_report.html"`)
    forwardSetCookie(flaskResponse, response)
    
    return response
  } catch (error) {
    console.error('Error downloading report:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}