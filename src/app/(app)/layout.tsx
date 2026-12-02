import { Nav } from "@/components/nav";
import { requireAnyUser } from "@/lib/auth";
import { tipsOn } from "@/lib/insights";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  // Each page checks again: shop pages let only the owner in, the calculator pages a calculator user too
  const user = await requireAnyUser();
  const tips = user.role === "owner" && (await tipsOn());
  return (
    <>
      <Nav tips={tips} limited={user.role === "owner" ? undefined : user.name} />
      <div className="md:pl-64 print:pl-0">
        <main className="mx-auto max-w-3xl px-5 lg:max-w-4xl pt-2 pb-36 md:pt-12 md:pb-20 print:max-w-none print:p-0">
          {children}
        </main>
      </div>
    </>
  );
}
