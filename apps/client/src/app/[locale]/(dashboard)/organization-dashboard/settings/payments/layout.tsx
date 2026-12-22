import { redirectInstructorOnly } from '../../__components/redirect-instructor-only';

export default async function Layout({ children }: { children: React.ReactNode }) {
  await redirectInstructorOnly();
  return children;
}
