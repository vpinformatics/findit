#!/usr/bin/env node
// Tiny stand-in for the Gemini REST API (generateContent), used ONLY to test the Edge Functions'
// request/response handling without an API key. It returns canned, schema-shaped JSON.
import http from 'node:http'
const PORT = Number(process.env.MOCK_GEMINI_PORT ?? 54340)
http.createServer(async (req, res) => {
  const chunks = []; for await (const c of req) chunks.push(c)
  const body = JSON.parse(Buffer.concat(chunks).toString() || '{}')
  const parts = body.contents?.[0]?.parts ?? []
  const text = parts.map((p) => p.text ?? '').join('\n')
  const images = parts.filter((p) => p.inlineData).length
  const props = body.generationConfig?.responseSchema?.properties ?? {}
  let out
  if ('category' in props) out = { category: 'bags', title: 'Black backpack', colour: 'Black', secondary_colours: ['red'], brand: 'Wildcraft', shape: 'rectangular', material: 'nylon', features: ['red zipper pulls', 'small keychain'], description: 'A black nylon backpack with red zipper pulls.', confidence: 0.91 }
  else out = { image_similarity: images >= 2 ? 0.82 : undefined, description_similarity: 0.9, matching_characteristics: ['Black nylon backpack', 'Red zipper pulls'], differences: ['Keychain not mentioned in found report'], explanation: 'The two reports appear to describe a similar black backpack.' }
  console.log(`[mock-gemini] ${req.url} images=${images} promptChars=${text.length}`)
  res.writeHead(200, { 'Content-Type': 'application/json' })
  res.end(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(out) }] } }] }))
}).listen(PORT, '127.0.0.1', () => console.log(`mock gemini on :${PORT}`))
