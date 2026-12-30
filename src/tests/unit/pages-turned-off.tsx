/**
 * A page around the part under test whose user has turned pages off. For the
 * tests of everything that has a link to one of them.
 */

import { configureStore } from '@reduxjs/toolkit'
import type { ComponentType, PropsWithChildren } from 'react'
import { Provider } from 'react-redux'

import { PageSwitchesProvider } from '@/components/PageSwitches'
import type { SidebarPageId } from '@/lib/constants/sidebar-pages'
import pageSwitchesReducer from '@/lib/redux/slices/pageSwitchesSlice'

/**
 * Makes the `wrapper` of `render()`: a store and the provider of a layout.
 *
 * @param offPageIds - The pages that are off. None: every page is on.
 * @example
 * render(<OverflowMenu {...props} open />, { wrapper: pagesTurnedOff('cockpit') })
 */
export function pagesTurnedOff(
  ...offPageIds: SidebarPageId[]
): ComponentType<PropsWithChildren> {
  const store = configureStore({
    reducer: { pageSwitches: pageSwitchesReducer },
  })
  const switches = { offPageIds, onboardingPageIds: [], at: 1 }
  return function PagesTurnedOff({ children }) {
    return (
      <Provider store={store}>
        <PageSwitchesProvider switches={switches}>
          {children}
        </PageSwitchesProvider>
      </Provider>
    )
  }
}
