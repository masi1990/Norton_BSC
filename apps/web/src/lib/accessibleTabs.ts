/** Shared ids/props for accessible tab + tabpanel wiring (WAI-ARIA tabs pattern). */

export function tabId(prefix: string, key: string): string {
  return `${prefix}-tab-${key}`;
}

export function tabPanelId(prefix: string, customId?: string): string {
  return customId ?? `${prefix}-panel`;
}

export function tabPanelProps(prefix: string, activeKey: string, customPanelId?: string) {
  return {
    id: tabPanelId(prefix, customPanelId),
    role: "tabpanel" as const,
    "aria-labelledby": tabId(prefix, activeKey),
    tabIndex: 0 as const
  };
}

export function tabButtonA11y(prefix: string, key: string, panelId: string, isActive: boolean) {
  return {
    id: tabId(prefix, key),
    role: "tab" as const,
    "aria-selected": isActive,
    "aria-controls": panelId,
    tabIndex: isActive ? 0 : (-1 as const)
  };
}
