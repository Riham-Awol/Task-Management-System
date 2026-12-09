import { redirect } from "next/navigation";
export default async function OrgIndex({ params }) {
  const { org } = await params;
  redirect(`/o/${org}/dashboard`);
}
