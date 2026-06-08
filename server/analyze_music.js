import { analyzeAndSplitMusic, loadMusicCatalog } from './resources.js'

await loadMusicCatalog()
const results = await analyzeAndSplitMusic()
console.log(JSON.stringify(results.map(item => ({
  trackId: item.trackId,
  title: item.title,
  silencePoints: item.silencePoints.length,
  segments: item.segments.length,
})), null, 2))
