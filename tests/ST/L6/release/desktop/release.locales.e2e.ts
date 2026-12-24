/**
 * @file 製品版に同梱する言語データが日本語と英語に限られることを確認する。
 * @see [アプリの画面とメニュー](../../../../../docs/specs/L4/ui.application-menu.md)
 */
import { test, expect } from '@playwright/test';
import { readdir } from 'node:fs/promises';

/** 配布物に日本語と英語の言語データだけが含まれることを確認する。@param なし @returns 完了 */
async function packagedLocales(): Promise<void> {
  const contents = 'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents';
  for (const directory of [`${contents}/Resources`, `${contents}/Frameworks/Electron Framework.framework/Versions/A/Resources`]) {
    const locales = (await readdir(directory)).filter(/** 言語ディレクトリを選ぶ。@param name 項目名 @returns 言語ディレクトリか */ (name) => name.endsWith('.lproj'));
    expect(locales).toContain('ja.lproj'); expect(locales).toContain('en.lproj');
    expect(locales.every(/** 対象言語かを確認する。@param name 項目名 @returns 日本語または英語か */ (name) => /^(ja|en)(_|\.)/.test(name))).toBe(true);
  }
}

test('配布物の言語データは日本語と英語に限定される', packagedLocales);
