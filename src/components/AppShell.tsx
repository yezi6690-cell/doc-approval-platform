'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import {
  App,
  Badge,
  Button,
  Drawer,
  Dropdown,
  Empty,
  Form,
  Grid,
  Input,
  Layout,
  Menu,
  Modal,
  Spin,
  Tag,
  Typography,
} from 'antd';
import {
  ApartmentOutlined,
  AuditOutlined,
  BellOutlined,
  BookOutlined,
  CheckOutlined,
  CloudUploadOutlined,
  DownOutlined,
  FolderOpenOutlined,
  KeyOutlined,
  LogoutOutlined,
  MenuOutlined,
  SafetyCertificateOutlined,
  ScheduleOutlined,
  SolutionOutlined,
  TeamOutlined,
} from '@ant-design/icons';
import type { MenuProps } from 'antd';
import type { AuthUser } from '@/lib/auth';
import { NOTIFICATION_TYPE_META, USER_ROLE_META } from '@/lib/constants';
import { apiFetch } from '@/lib/client-api';

const { Header, Sider, Content } = Layout;

interface NotificationItem {
  id: string;
  type: string;
  title: string;
  content: string;
  linkUrl: string | null;
  isRead: boolean;
  createdAt: string;
}

export default function AppShell({
  user,
  unreadNotifications = 0,
  children,
}: {
  user: AuthUser;
  unreadNotifications?: number;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { message } = App.useApp();
  const screens = Grid.useBreakpoint();
  const hasMountedScreens = Object.keys(screens).length > 0;
  const isInlineSidebar = !hasMountedScreens || Boolean(screens.md);
  const [siderCollapsed, setSiderCollapsed] = useState(false);
  const [mobileExpanded, setMobileExpanded] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const canChangePassword = user.role === 'ADMIN' || user.role === 'SENIOR';
  const [pwdModalOpen, setPwdModalOpen] = useState(false);
  const [pwdSubmitting, setPwdSubmitting] = useState(false);
  const [pwdForm] = Form.useForm<{
    currentPassword: string;
    newPassword: string;
    confirmPassword: string;
  }>();

  useEffect(() => {
    if (screens.md) {
      setMobileExpanded(false);
    }
  }, [screens.md]);

  const [unreadCount, setUnreadCount] = useState(unreadNotifications);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifLoading, setNotifLoading] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);

  const loadNotifications = useCallback(async () => {
    setNotifLoading(true);
    try {
      const res = await apiFetch<{
        notifications: NotificationItem[];
        unreadCount: number;
      }>('/api/notifications');
      setNotifications(res.notifications);
      setUnreadCount(res.unreadCount);
    } catch {
      // handled gracefully
    } finally {
      setNotifLoading(false);
    }
  }, []);

  useEffect(() => {
    setUnreadCount(unreadNotifications);
  }, [unreadNotifications]);

  useEffect(() => {
    let closed = false;
    const es = new EventSource('/api/notifications/stream');

    es.onmessage = (event) => {
      if (closed) return;
      try {
        const data = JSON.parse(event.data);
        if (typeof data?.unreadCount === 'number') {
          setUnreadCount(data.unreadCount);
          if (data.type === 'NEW_NOTIFICATION' && notifOpen) {
            loadNotifications();
          }
        }
      } catch {
        // Ignore malformed payload
      }
    };

    const pollTimer = setInterval(() => {
      fetch('/api/notifications', { credentials: 'include' })
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (!closed && typeof data?.unreadCount === 'number') {
            setUnreadCount(data.unreadCount);
          }
        })
        .catch(() => undefined);
    }, 30_000);

    return () => {
      closed = true;
      clearInterval(pollTimer);
      es.close();
    };
  }, [notifOpen, loadNotifications]);

  const openNotificationDrawer = () => {
    setNotifOpen(true);
    loadNotifications();
  };

  const handleClickNotification = async (item: NotificationItem) => {
    if (!item.isRead) {
      try {
        const res = await apiFetch<{ unreadCount: number }>(
          `/api/notifications/${item.id}/read`,
          { method: 'PATCH' }
        );
        setUnreadCount(res.unreadCount);
        setNotifications((prev) =>
          prev.map((n) => (n.id === item.id ? { ...n, isRead: true } : n))
        );
      } catch {
        // Ignore
      }
    }
    if (item.linkUrl) {
      setNotifOpen(false);
      router.push(item.linkUrl);
    }
  };

  const handleReadAll = async () => {
    try {
      await apiFetch('/api/notifications/read-all', { method: 'POST' });
      setUnreadCount(0);
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
      message.success('已全部标为已读');
    } catch (err) {
      message.error(err instanceof Error ? err.message : '操作失败');
    }
  };

  const menuItems = useMemo<MenuProps['items']>(() => {
    const items: MenuProps['items'] = [];

    if (user.role === 'ADMIN') {
      items.push(
        {
          key: '/admin/submissions',
          icon: <AuditOutlined />,
          label: '材料审批台',
        },
        {
          key: '/admin/tasks',
          icon: <ScheduleOutlined />,
          label: '专项收集任务',
        },
        {
          key: '/admin/categories',
          icon: <ApartmentOutlined />,
          label: '归档目录管理',
        },
        {
          key: '/admin/users',
          icon: <TeamOutlined />,
          label: '账号维护面板',
        }
      );
    }

    if (user.role === 'COLLEGE') {
      items.push(
        {
          key: '/college/tasks',
          icon: <ScheduleOutlined />,
          label: '专项收集任务',
        },
        {
          key: '/college/submissions',
          icon: <FolderOpenOutlined />,
          label: '本院申报管理',
        },
        {
          key: '/college/upload',
          icon: <CloudUploadOutlined />,
          label: '日常材料上报',
        }
      );
    }

    if (user.role === 'SENIOR') {
      items.push({
        key: '/senior',
        icon: <SolutionOutlined />,
        label: '院长阅批工作台',
      });
    }

    items.push({
      key: '/library',
      icon: <BookOutlined />,
      label: '内部共享资料库',
    });

    return items;
  }, [user.role]);

  const selectedKey = useMemo(() => {
    if (pathname.startsWith('/admin/submissions')) return '/admin/submissions';
    if (pathname.startsWith('/admin/tasks')) return '/admin/tasks';
    if (pathname.startsWith('/admin/categories')) return '/admin/categories';
    if (pathname.startsWith('/admin/users')) return '/admin/users';
    if (pathname.startsWith('/college/tasks')) return '/college/tasks';
    if (pathname.startsWith('/college/submissions')) return '/college/submissions';
    if (pathname.startsWith('/college/upload')) return '/college/upload';
    if (pathname.startsWith('/senior')) return '/senior';
    if (pathname.startsWith('/library')) return '/library';
    return '/library';
  }, [pathname]);

  const roleMeta = USER_ROLE_META[user.role];

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
      message.success('已安全退出登录');
      router.push('/login');
      router.refresh();
    } catch (err) {
      message.error(err instanceof Error ? err.message : '退出失败');
    } finally {
      setLoggingOut(false);
    }
  };

  const handleChangePassword = async (values: {
    currentPassword: string;
    newPassword: string;
    confirmPassword: string;
  }) => {
    setPwdSubmitting(true);
    try {
      await apiFetch('/api/auth/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(values),
      });
      message.success('登录密码修改成功，下次登录请使用新密码');
      setPwdModalOpen(false);
      pwdForm.resetFields();
    } catch (err) {
      message.error(err instanceof Error ? err.message : '修改密码失败');
    } finally {
      setPwdSubmitting(false);
    }
  };

  const renderMenu = (onSelectDone?: () => void) => (
    <Menu
      theme="dark"
      mode="inline"
      selectedKeys={[selectedKey]}
      items={menuItems}
      onClick={({ key }) => {
        router.push(key);
        onSelectDone?.();
      }}
      style={{ borderInlineEnd: 0, paddingInline: 8, paddingTop: 8 }}
    />
  );

  const isSidebarOpen = isInlineSidebar ? !siderCollapsed : mobileExpanded;

  return (
    <Layout
      hasSider={isInlineSidebar || undefined}
      style={{ minHeight: '100vh' }}
    >
      {isInlineSidebar && (
        <Sider
          width={236}
          collapsible
          collapsed={siderCollapsed}
          collapsedWidth={0}
          trigger={null}
          className={hasMountedScreens ? '' : 'hidden md:block'}
          style={{
            position: 'sticky',
            top: 0,
            height: '100vh',
            overflow: 'hidden',
            background: 'linear-gradient(180deg, #0b1324 0%, #111c35 100%)',
            transition: 'all 0.24s cubic-bezier(0.2, 0, 0, 1)',
            boxShadow: siderCollapsed
              ? 'none'
              : '4px 0 18px rgba(15, 23, 42, 0.12)',
          }}
        >
          <div className="h-full w-[236px] flex flex-col justify-between overflow-y-auto">
            <div>
              <div className="px-4 py-5 border-b border-slate-800/80 flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-blue-500 to-blue-700 text-white flex items-center justify-center shadow-md shadow-blue-950/50 shrink-0">
                  <SafetyCertificateOutlined style={{ fontSize: 18 }} />
                </div>
                <div className="min-w-0">
                  <div className="text-white font-semibold text-[15px] tracking-wide leading-snug truncate">
                    高校学院资料平台
                  </div>
                  <div className="text-slate-400 text-[11px] mt-0.5 truncate">
                    整理归档 · 审批阅览
                  </div>
                </div>
              </div>
              {renderMenu()}
            </div>

            <div className="p-3.5 mx-3 mt-3 mb-12 rounded-xl bg-slate-800/50 border border-slate-700/60">
              <div className="text-[11px] text-slate-400">当前登录身份</div>
              <div className="text-xs font-medium text-slate-200 truncate mt-1">
                {user.displayName}
              </div>
              <div className="text-[11px] text-blue-400 mt-0.5">
                {roleMeta.label}
              </div>
            </div>
          </div>
        </Sider>
      )}

      {hasMountedScreens && !isInlineSidebar && (
        <>
          {mobileExpanded && (
            <div
              className="fixed inset-0 top-[60px] bg-slate-900/35 z-40 transition-opacity duration-200"
              onClick={() => setMobileExpanded(false)}
            />
          )}
          <aside
            aria-hidden={!mobileExpanded}
            style={{
              position: 'fixed',
              left: 0,
              top: 60,
              height: 'calc(100vh - 60px)',
              width: mobileExpanded ? 236 : 0,
              overflow: 'hidden',
              background: 'linear-gradient(180deg, #0b1324 0%, #111c35 100%)',
              zIndex: 45,
              transition: 'width 0.24s cubic-bezier(0.2, 0, 0, 1)',
              boxShadow: mobileExpanded
                ? '4px 0 16px rgba(15, 23, 42, 0.24)'
                : 'none',
            }}
          >
            <div className="h-full w-[236px] overflow-y-auto pt-2">
              {renderMenu(() => setMobileExpanded(false))}
            </div>
          </aside>
        </>
      )}

      <Layout className="min-w-0 flex-1">
        <Header
          style={{
            padding: '0 20px',
            height: 60,
            lineHeight: 'normal',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            background: 'rgba(255, 255, 255, 0.88)',
            backdropFilter: 'blur(10px)',
            WebkitBackdropFilter: 'blur(10px)',
            borderBottom: '1px solid rgba(226, 232, 240, 0.85)',
            boxShadow: '0 1px 2px rgba(15, 23, 42, 0.03)',
            position: 'sticky',
            top: 0,
            zIndex: 50,
          }}
        >
          <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
            <Button
              type="text"
              className="shrink-0 hover:bg-slate-100"
              title={isSidebarOpen ? '隐藏左侧菜单栏' : '展开左侧菜单栏'}
              aria-label={isSidebarOpen ? '隐藏左侧菜单栏' : '展开左侧菜单栏'}
              aria-expanded={isSidebarOpen}
              icon={<MenuOutlined style={{ fontSize: 16 }} />}
              onClick={() => {
                if (isInlineSidebar) {
                  setMobileExpanded(false);
                  setSiderCollapsed((prev) => !prev);
                } else {
                  setMobileExpanded((prev) => !prev);
                }
              }}
            />
            <Typography.Text
              strong
              className="text-slate-800 text-sm sm:text-[15px] tracking-tight truncate"
            >
              内部资料管理与在线审批平台
            </Typography.Text>
            <span className="hidden xl:inline-flex shrink-0">
              <Tag color="geekblue" style={{ marginInlineEnd: 0 }}>
                多端协同 · 1:1 原貌阅批
              </Tag>
            </span>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <Badge count={unreadCount} size="small" overflowCount={99}>
              <Button
                type="text"
                icon={<BellOutlined style={{ fontSize: 18 }} />}
                aria-label="站内消息"
                onClick={openNotificationDrawer}
              />
            </Badge>

            {canChangePassword ? (
              <Dropdown
                trigger={['click']}
                menu={{
                  items: [
                    {
                      key: 'change-password',
                      icon: <KeyOutlined />,
                      label: '修改我的密码',
                      onClick: () => setPwdModalOpen(true),
                    },
                    { type: 'divider' },
                    {
                      key: 'logout',
                      icon: <LogoutOutlined />,
                      danger: true,
                      label: '退出登录',
                      onClick: handleLogout,
                    },
                  ],
                }}
              >
                <button
                  type="button"
                  aria-label="用户菜单"
                  className="flex items-center gap-1.5 px-2 py-1 rounded-md hover:bg-slate-100 transition-colors border-0 bg-transparent cursor-pointer"
                >
                  <Tag color={roleMeta.color} style={{ marginInlineEnd: 0 }}>
                    {roleMeta.shortLabel}
                  </Tag>
                  <span className="hidden sm:inline text-sm font-medium text-slate-800 max-w-[140px] truncate">
                    {user.displayName}
                  </span>
                  <DownOutlined className="text-[10px] text-slate-400" />
                </button>
              </Dropdown>
            ) : (
              <div className="flex items-center gap-2">
                <Tag color={roleMeta.color} style={{ marginInlineEnd: 0 }}>
                  {roleMeta.shortLabel}
                </Tag>
                <span className="hidden sm:inline text-sm font-medium text-slate-800 max-w-[140px] truncate">
                  {user.displayName}
                </span>
              </div>
            )}

            <Button
              size="small"
              icon={<LogoutOutlined />}
              loading={loggingOut}
              onClick={handleLogout}
            >
              退出
            </Button>
          </div>
        </Header>

        <Content className="p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
          {children}
        </Content>
      </Layout>

      <Drawer
        title={
          <div className="flex items-center justify-between pr-2">
            <span>站内消息通知中心</span>
            {unreadCount > 0 && (
              <Tag color="red" style={{ marginInlineEnd: 0 }}>
                {unreadCount} 条未读
              </Tag>
            )}
          </div>
        }
        open={notifOpen}
        onClose={() => setNotifOpen(false)}
        size={420}
        extra={
          unreadCount > 0 && (
            <Button
              size="small"
              icon={<CheckOutlined />}
              onClick={handleReadAll}
            >
              全部标为已读
            </Button>
          )
        }
      >
        {notifLoading ? (
          <div className="py-16 text-center">
            <Spin description="加载站内消息..." />
          </div>
        ) : notifications.length === 0 ? (
          <Empty description="暂无站内消息通知" className="py-16" />
        ) : (
          <div className="space-y-3">
            {notifications.map((n) => {
              const typeMeta =
                NOTIFICATION_TYPE_META[n.type] || NOTIFICATION_TYPE_META.INFO;
              return (
                <div
                  key={n.id}
                  onClick={() => handleClickNotification(n)}
                  className={`p-3.5 rounded-lg border transition-colors ${
                    n.linkUrl ? 'cursor-pointer' : ''
                  } ${
                    n.isRead
                      ? 'border-slate-200 bg-white hover:bg-slate-50'
                      : 'border-blue-200 bg-blue-50/50 hover:bg-blue-50'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      {!n.isRead && (
                        <span className="w-2 h-2 rounded-full bg-red-500 shrink-0" />
                      )}
                      <Tag color={typeMeta.color} style={{ marginInlineEnd: 0 }}>
                        {typeMeta.label}
                      </Tag>
                      <span className="text-xs text-slate-400 truncate">
                        {new Date(n.createdAt).toLocaleString('zh-CN')}
                      </span>
                    </div>
                  </div>
                  <div className="text-sm font-semibold text-slate-900 mt-1.5">
                    {n.title}
                  </div>
                  <div className="text-xs text-slate-600 mt-1 leading-relaxed">
                    {n.content}
                  </div>
                  {n.linkUrl && (
                    <div className="text-xs text-blue-700 mt-2 font-medium">
                      点击查看并处理 →
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Drawer>

      {canChangePassword && (
        <Modal
          title="修改我的密码"
          open={pwdModalOpen}
          onCancel={() => {
            setPwdModalOpen(false);
            pwdForm.resetFields();
          }}
          onOk={() => pwdForm.submit()}
          confirmLoading={pwdSubmitting}
          okText="确认修改密码"
          destroyOnHidden
        >
          <Form
            form={pwdForm}
            layout="vertical"
            onFinish={handleChangePassword}
          >
            <Form.Item
              label="当前原密码"
              name="currentPassword"
              rules={[{ required: true, message: '请输入当前使用的原密码' }]}
            >
              <Input.Password placeholder="请输入原密码" autoComplete="current-password" />
            </Form.Item>
            <Form.Item
              label="新密码（不少于 6 位）"
              name="newPassword"
              rules={[
                { required: true, message: '请输入新密码' },
                { min: 6, message: '新密码至少需要 6 位字符' },
                { max: 72, message: '新密码长度不能超过 72 位字符' },
              ]}
            >
              <Input.Password placeholder="请输入至少 6 位新密码" autoComplete="new-password" />
            </Form.Item>
            <Form.Item
              label="再次确认新密码"
              name="confirmPassword"
              dependencies={['newPassword']}
              rules={[
                { required: true, message: '请再次输入新密码进行确认' },
                ({ getFieldValue }) => ({
                  validator(_, value) {
                    if (!value || getFieldValue('newPassword') === value) {
                      return Promise.resolve();
                    }
                    return Promise.reject(new Error('两次输入的新密码不一致'));
                  },
                }),
              ]}
            >
              <Input.Password placeholder="请再次输入新密码" autoComplete="new-password" />
            </Form.Item>
          </Form>
        </Modal>
      )}
    </Layout>
  );
}
