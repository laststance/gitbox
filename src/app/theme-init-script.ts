import { SIDEBAR_PAGE_IDS } from '@/lib/constants/sidebar-pages'
import { DARK_THEME_IDS } from '@/lib/constants/themes'

/**
 * Runs in the `<head>` before anything is painted, and before React.
 *
 * Without it the default light theme would paint first, and
 * {@link ThemeApplicator} would swap to the theme of the user after mount: a
 * white flash on every load. It reads the key the storage middleware writes
 * (`gitbox-state`, shape `{ version: 0, state: { settings } }`) and sets on
 * `<html>`:
 *
 * - `data-theme` and the class `dark`
 * - `data-density="compact"` for Compact Mode, so the cards do not shrink later
 * - `--sidebar-order-<id>` for the order of the page links. The server renders
 *   them in the default order, and until React has taken over
 *   {@link SidebarPages} draws them by these numbers. The rule is that of
 *   {@link orderSidebarPages}, written again because no module is there yet;
 *   `theme-init-script.test.ts` runs both.
 *
 * `suppressHydrationWarning` on `<html>` covers what it sets. Rendered by the
 * root layout. In the syntax of old browsers, because nothing compiles it.
 */
export const themeInitScript = `(function(){try{var raw=localStorage.getItem('gitbox-state');var root=document.documentElement;var theme;if(raw){var parsed=JSON.parse(raw);var settings=parsed&&parsed.state&&parsed.state.settings;theme=settings&&settings.theme;if(settings&&settings.compactMode===true)root.setAttribute('data-density','compact');var stored=settings&&settings.sidebarPageOrder;if(Array.isArray(stored)){var ids=${JSON.stringify(SIDEBAR_PAGE_IDS)};var order=stored.filter(function(id,i){return ids.indexOf(id)!==-1&&stored.indexOf(id)===i;});ids.forEach(function(id,i){if(order.indexOf(id)===-1)order.splice(i===0?0:order.indexOf(ids[i-1])+1,0,id);});order.forEach(function(id,i){root.style.setProperty('--sidebar-order-'+id,String(i));});}}if(!theme||theme==='system'){var prefersDark=window.matchMedia&&window.matchMedia('(prefers-color-scheme: dark)').matches;root.classList.toggle('dark',prefersDark);return;}var darkThemes=${JSON.stringify(DARK_THEME_IDS)};root.setAttribute('data-theme',theme);root.classList.toggle('dark',darkThemes.indexOf(theme)!==-1);}catch(e){}})();`
