'use client';

import React from 'react';
import { AntdRegistry } from '@ant-design/nextjs-registry';
import { App, ConfigProvider } from 'antd';
import zhCN from 'antd/locale/zh_CN';

const FONT_FAMILY =
  "-apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', 'Helvetica Neue', Arial, sans-serif";

export default function AntdProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <AntdRegistry>
      <ConfigProvider
        locale={zhCN}
        theme={{
          token: {
            colorPrimary: '#1d4ed8',
            colorInfo: '#2563eb',
            colorSuccess: '#16a34a',
            colorWarning: '#d97706',
            colorError: '#dc2626',
            colorTextBase: '#0f172a',
            colorBgLayout: '#f4f7fb',
            colorBorder: '#cbd5e1',
            colorBorderSecondary: '#e2e8f0',
            borderRadius: 8,
            borderRadiusLG: 12,
            borderRadiusSM: 6,
            fontFamily: FONT_FAMILY,
            boxShadowSecondary:
              '0 10px 28px -6px rgba(15, 23, 42, 0.12), 0 4px 10px -4px rgba(15, 23, 42, 0.06)',
          },
          components: {
            Layout: {
              siderBg: '#0f172a',
              headerBg: 'rgba(255, 255, 255, 0.9)',
              bodyBg: '#f4f7fb',
            },
            Menu: {
              darkItemBg: 'transparent',
              darkSubMenuItemBg: 'transparent',
              darkItemSelectedBg: '#2563eb',
              darkItemHoverBg: 'rgba(255, 255, 255, 0.08)',
              itemBorderRadius: 8,
              itemMarginInline: 10,
              itemHeight: 42,
            },
            Card: {
              headerBg: 'transparent',
              headerFontSize: 15,
              borderRadiusLG: 12,
              boxShadowTertiary:
                '0 1px 3px 0 rgba(15, 23, 42, 0.04), 0 1px 2px -1px rgba(15, 23, 42, 0.03)',
            },
            Table: {
              headerBg: '#f8fafc',
              headerColor: '#334155',
              headerSplitColor: '#e2e8f0',
              rowHoverBg: '#f8fafc',
              borderColor: '#f1f5f9',
              cellPaddingBlock: 14,
              cellPaddingInline: 16,
            },
            Button: {
              fontWeight: 500,
              primaryShadow: '0 2px 6px rgba(29, 78, 216, 0.22)',
              defaultBorderColor: '#cbd5e1',
            },
            Input: {
              activeShadow: '0 0 0 3px rgba(37, 99, 235, 0.12)',
            },
            Select: {
              optionSelectedBg: '#eff6ff',
            },
            Modal: {
              borderRadiusLG: 14,
            },
            Tabs: {
              itemSelectedColor: '#1d4ed8',
              inkBarColor: '#1d4ed8',
              titleFontSize: 14,
            },
          },
        }}
      >
        <App>{children}</App>
      </ConfigProvider>
    </AntdRegistry>
  );
}
