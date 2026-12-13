/** 各スイートのtestMatchを維持し、レイヤー直下のconverterだけを変換専用にする。 */
export const appProjects = [
  { name: 'editor', testIgnore: /\/tests\/ST\/L[1-6]\/converter\// },
  { name: 'converter', testIgnore: /^(?!.*\/tests\/ST\/L[1-6]\/converter\/)/ },
];
