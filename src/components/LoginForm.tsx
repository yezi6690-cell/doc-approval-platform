'use client';

import React, { useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Alert, Button, Card, Form, Input, Typography } from 'antd';
import {
  CheckCircleFilled,
  LockOutlined,
  SafetyCertificateOutlined,
  UserOutlined,
} from '@ant-design/icons';
import { apiFetch } from '@/lib/client-api';

interface LoginResponse {
  user: {
    id: string;
    username: string;
    displayName: string;
    role: 'ADMIN' | 'COLLEGE' | 'SENIOR';
  };
  homeRoute: string;
}

export default function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (values: { username: string; password: string }) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await apiFetch<LoginResponse>('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(values),
      });

      const nextParam = searchParams.get('next');
      const target =
        nextParam && nextParam.startsWith('/') && !nextParam.startsWith('//')
          ? nextParam
          : data.homeRoute;

      router.push(target);
      router.refresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '登录失败，请重试');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center login-bg-pattern p-4 sm:p-6">
      <div className="w-full max-w-[440px]">
        <div className="text-center mb-7">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-gradient-to-br from-blue-600 to-blue-800 text-white shadow-lg shadow-blue-900/20 mb-4">
            <SafetyCertificateOutlined style={{ fontSize: 28 }} />
          </div>
          <Typography.Title
            level={3}
            style={{
              margin: 0,
              color: '#0f172a',
              fontWeight: 700,
              letterSpacing: '-0.01em',
            }}
          >
            高校学院资料整理与在线审批阅览平台
          </Typography.Title>
          <Typography.Text
            type="secondary"
            className="block mt-2 text-sm text-slate-500"
          >
            面向各学院、行政管理中枢与院领导的一体化数字协同平台
          </Typography.Text>
        </div>

        <Card
          className="rounded-2xl border-slate-200/90 shadow-[0_12px_36px_-8px_rgba(15,23,42,0.1)]"
          styles={{ body: { padding: '28px 28px 24px' } }}
        >
          {errorMsg && (
            <Alert
              type="error"
              showIcon
              title={errorMsg}
              className="mb-5 rounded-lg"
            />
          )}

          <Form
            layout="vertical"
            size="large"
            onFinish={handleSubmit}
            requiredMark={false}
          >
            <Form.Item
              label={<span className="text-slate-700 font-medium text-sm">登录账号</span>}
              name="username"
              rules={[{ required: true, message: '请输入登录账号' }]}
            >
              <Input
                prefix={<UserOutlined className="text-slate-400 mr-1" />}
                placeholder="请输入学院账号 / 行政账号 / 领导账号"
                autoComplete="username"
              />
            </Form.Item>

            <Form.Item
              label={<span className="text-slate-700 font-medium text-sm">登录密码</span>}
              name="password"
              rules={[{ required: true, message: '请输入登录密码' }]}
            >
              <Input.Password
                prefix={<LockOutlined className="text-slate-400 mr-1" />}
                placeholder="请输入密码"
                autoComplete="current-password"
              />
            </Form.Item>

            <Form.Item className="mb-0 pt-1">
              <Button
                type="primary"
                htmlType="submit"
                loading={loading}
                block
                size="large"
                style={{ height: 44, fontSize: 15, fontWeight: 600 }}
              >
                登录平台
              </Button>
            </Form.Item>
          </Form>

          <div className="mt-6 pt-4 border-t border-slate-100 space-y-2 text-xs text-slate-500">
            <div className="flex items-start gap-2">
              <CheckCircleFilled className="text-blue-600 mt-0.5 shrink-0" />
              <span>支持同一学院多台电脑与多浏览器同时登录在线，互不挤下线</span>
            </div>
            <div className="flex items-start gap-2">
              <CheckCircleFilled className="text-blue-600 mt-0.5 shrink-0" />
              <span>内置全格式免下载 1:1 原貌在线文档预览与实时流转状态同步</span>
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}
