'use strict';

const baseUrl = 'http://127.0.0.1:4180';

module.exports = {
  ci: {
    collect: {
      startServerCommand: 'E2E_PORT=4180 node tests/e2e/helpers/static-server.mjs',
      startServerReadyPattern: 'Serving',
      numberOfRuns: 3,
      url: [
        '/freebies/',
        '/freebies/catalog/',
        '/freebies/r/elements-of-ai/',
        '/freebies/kits/filipino-starter-path/',
        '/freebies/lab/',
        '/work/ai-freebies-river/'
      ].map((route) => baseUrl + route),
      settings: {
        chromeFlags: '--no-sandbox --disable-dev-shm-usage',
        onlyCategories: ['performance', 'accessibility', 'best-practices', 'seo']
      }
    },
    assert: {
      assertions: {
        'categories:performance': ['error', { minScore: 0.90, aggregationMethod: 'median' }],
        'categories:accessibility': ['error', { minScore: 0.95, aggregationMethod: 'median' }],
        'cumulative-layout-shift': ['error', { maxNumericValue: 0.1, aggregationMethod: 'median' }]
      }
    },
    upload: { target: 'filesystem', outputDir: '.lighthouseci/reports' }
  }
};
