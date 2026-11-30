import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';

/** The standard most banks are held to (UAE TDRA and the EU Accessibility Act both point at WCAG 2.1 AA). */
export const WCAG_21_AA = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];

export interface A11yIssue {
  rule: string;
  impact: string;
  help: string;
  targets: string[];
}

/**
 * Runs axe-core on what is on screen now and returns one line per broken rule. Returning a plain
 * list (not axe's full result) makes the failure message readable: `expect(issues).toEqual([])`
 * prints exactly which rule failed on which element.
 */
export async function a11yIssues(page: Page, include?: string): Promise<A11yIssue[]> {
  let builder = new AxeBuilder({ page }).withTags(WCAG_21_AA);
  if (include) builder = builder.include(include);
  const { violations } = await builder.analyze();
  return violations.map((v) => ({
    rule: v.id,
    impact: v.impact ?? 'unknown',
    help: v.help,
    targets: v.nodes.map((n) => n.target.join(' ')),
  }));
}
