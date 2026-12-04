import { redirect } from 'next/navigation';
import { getCurrentUser, getHomeRouteForRole } from '@/lib/auth';

export default async function RootPage() {
  const user = await getCurrentUser();
  if (!user) {
    redirect('/login');
  }
  redirect(getHomeRouteForRole(user.role));
}
