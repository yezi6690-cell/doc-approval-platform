import type { Metadata } from 'next';
import AntdProvider from '@/components/AntdProvider';
import './globals.css';

export const metadata: Metadata = {
  title: '高校学院资料整理与在线审批阅览平台',
  description: '面向高校各二级学院与行政管理端的资料申报、审批流转与内部共享阅览平台',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN">
      <body>
        <AntdProvider>{children}</AntdProvider>
      </body>
    </html>
  );
}
