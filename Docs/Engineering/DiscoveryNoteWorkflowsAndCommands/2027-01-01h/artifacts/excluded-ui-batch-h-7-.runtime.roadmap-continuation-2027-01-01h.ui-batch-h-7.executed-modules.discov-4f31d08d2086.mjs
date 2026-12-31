export const namespace = 'H Discovery';
export const wordPath = namespace + '/Words.md', largePath = namespace + '/Large.md', witnessPath = namespace + '/Witness.md';
export const outlinePath = namespace + '/Outline.md', outlineText = '# **Alpha** Ω\r\nfirst\r\n## Child [[Target|Alias]]\r\nchild body\r\n# Beta\r\nsecond\r\n';
export const movedOutlineText = '# Beta\r\nsecond\r\n# **Alpha** Ω\r\nfirst\r\n## Child [[Target|Alias]]\r\nchild body\r\n';
export const wordBody = 'rock’n’roll 中文 😀\r\n';
export const wordText = '---\r\naliases: [H Disco alias]\r\ntags: [HDiscoCase/Child, hdiscocase]\r\n---\r\n' + wordBody;
export const largeText = Array.from({length: 6207}, (_, index) => '# HDiscovery Heading ' + String(index).padStart(5, '0') + '\r\n#HDiscovery/Item' + String(index).padStart(5, '0') + '\r\n').join('');
export const rankingPaths = [
  ...Array.from({length: 18}, (_, index) => namespace + '/Ranking/HDiscoPick' + String(index).padStart(2, '0') + '.md'),
  namespace + '/Ignored/HDiscoPick.md',
  ...Array.from({length: 3}, (_, index) => namespace + '/Ranking/' + [...'HDiscoPick'].join('x'.repeat(12)) + index + '.md'),
];
export const inputs = [
  [wordPath, wordText], [largePath, largeText], [outlinePath, outlineText], [witnessPath, '# Original witness Ω\r\n'],
  [namespace + '/Links A.md', '[[H Disco missing target]]\r\n'], [namespace + '/Links B.md', '[[H Disco missing target]]\r\n'],
  [namespace + '/Mixed tags.md', '---\r\ntags: [HDiscoCase/Child, hdiscocase]\r\n---\r\n#hdiscocase/child #HDISCOCASE/Child #hdiscocase/child #hdiscocase\r\n'],
  [namespace + '/View.canvas', '{"nodes":[],"edges":[]}\r\n'],
  [namespace + '/View.svg', '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="120" viewBox="0 0 300 120"><rect width="300" height="120" fill="#164c63"/><text x="20" y="65" fill="white" font-size="24">H Discovery Ω</text></svg>'],
  ...rankingPaths.map(path => [path, '# Synthetic ranking fixture\r\n']),
];
export const requirements = {
  namespace, corePlugins: ['switcher', 'tag-pane', 'global-search', 'outline', 'word-count', 'canvas'],
  coreSettings: {switcher: {showExistingOnly: false, showAttachments: true, showAllFileTypes: false}},
  appSettings: {markdownAutosave: false, userIgnoreFilters: [namespace + '/Ignored/']},
  reference: {version: 'retained Obsidian 1.15.1', appSha256: '31c39502ad7ca49b003ea3fb2fef5889b00160c0290e548e3cc5c6506b8c4d31', scope: 'Finite actual Slopsidian UI and selected pure native comparison; full private/grammar/timing/platform scope remains open.'},
};
