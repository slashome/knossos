type Route = {
  path: string
  name: string
  file: string
}

export const allRoutes: Route[] = [
  {
    path: '/moderation/quotes',
    name: 'File de modération',
    file: 'moderation/QuotesQueue.vue',
  },
  {
    path: '/moderation/quotes/:id',
    name: 'Modération d’une citation',
    file: 'moderation/QuoteReview.vue',
  },
  {
    path: '/imports/corpus',
    name: 'Import d’un corpus',
    file: 'imports/CorpusImport.vue',
  },
]
