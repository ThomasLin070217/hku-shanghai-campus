export function page(experience: 'opening' | 'survey' | 'levels', options: {checkpoint?: string; fresh?: boolean} = {}): string {
  const next = new URLSearchParams(typeof location !== 'undefined' ? location.search : '');
  next.set('experience', experience);
  next.delete('fresh');
  if (options.checkpoint) next.set('checkpoint', options.checkpoint);
  else next.delete('checkpoint');
  if (options.fresh) next.set('fresh', '1');
  return `?${next.toString()}`;
}
