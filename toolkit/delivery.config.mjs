/** Public tool policy only. Never put account records or credentials here. */
export default {
  privacyRequired: true,
  viewports: [320, 375, 390, 430, 768, 1440],
  accessibilityWidths: [375, 1440],
  performance: {
    paths: ['/', '/contact/'],
    runs: 3,
    // Populate only after reviewing a measured baseline. Scores are 0–100.
    minimumScore: null,
  },
};
