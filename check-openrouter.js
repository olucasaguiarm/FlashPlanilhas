async function check() {
  const r = await fetch('https://openrouter.ai/api/v1/models');
  const d = await r.json();
  const freeVision = d.data.filter(m => m.pricing.prompt === '0' && m.architecture?.modality && String(m.architecture.modality).includes('image'));
  console.log('Free Vision Models:', freeVision.map(m=>m.id));
}
check();
