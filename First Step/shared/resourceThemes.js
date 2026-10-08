export const RESOURCE_THEMES = {
  water: { accent: '#2f6fb8', soft: '#cfe4f7', line: '#a8c8e8' },
  sun: { accent: '#d9791f', soft: '#fde6b0', line: '#f0c98a' },
  air: { accent: '#3f8f5a', soft: '#d6efd6', line: '#a9d4ae' },
  soil: { accent: '#7a4d2c', soft: '#ecd9c3', line: '#d2b595' },
};

export function resourceThemeStyle(kind) {
  const theme = RESOURCE_THEMES[kind];
  return { '--resource-accent': theme.accent, '--resource-soft': theme.soft, '--resource-line': theme.line };
}
