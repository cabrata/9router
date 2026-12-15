"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { useNotificationStore } from "@/store/notificationStore";
import Sidebar from "../Sidebar";
import Header from "../Header";

function getToastStyle(type) {
  if (type === "success") {
    return {
      wrapper: "border-green-500/30 bg-green-500/10 text-green-700 dark:text-green-400",
      icon: "check_circle",
    };
  }
  if (type === "error") {
    return {
      wrapper: "border-red-500/30 bg-red-500/10 text-red-600 dark:text-red-400",
      icon: "error",
    };
  }
  if (type === "warning") {
    return {
      wrapper: "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400",
      icon: "warning",
    };
  }
  return {
    wrapper: "border-blue-500/30 bg-blue-500/10 text-blue-600 dark:text-blue-400",
    icon: "info",
  };
}

export default function DashboardLayout({ children }) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const menuButtonRef = useRef(null);
  const closeButtonRef = useRef(null);
  const pathname = usePathname();
  const notifications = useNotificationStore((state) => state.notifications);
  const removeNotification = useNotificationStore((state) => state.removeNotification);

  useEffect(() => {
    if (!sidebarOpen) return;
    const desktop = window.matchMedia("(min-width: 64rem)");
    const closeOnDesktop = (event) => {
      if (event.matches) setSidebarOpen(false);
    };
    const menuButton = menuButtonRef.current;
    closeButtonRef.current?.focus();
    desktop.addEventListener("change", closeOnDesktop);
    closeOnDesktop(desktop);
    return () => {
      desktop.removeEventListener("change", closeOnDesktop);
      if (!desktop.matches) menuButton?.focus();
    };
  }, [sidebarOpen]);

  const closeSidebar = () => setSidebarOpen(false);

  function handleDrawerKeys(event) {
    const drawer = event.currentTarget;
    if (!sidebarOpen || event.target.closest('[role="dialog"], [role="alertdialog"]') !== drawer) return;
    if (event.key === "Escape") {
      event.preventDefault();
      closeSidebar();
    } else if (event.key === "Tab") {
      const controls = [...drawer.querySelectorAll("a[href], button:not(:disabled)")]
        .filter((control) => control.getClientRects().length > 0);
      const first = controls[0];
      const last = controls.at(-1);
      if (event.shiftKey ? event.target === first : event.target === last) {
        event.preventDefault();
        (event.shiftKey ? last : first)?.focus();
      }
    }
  }

  return (
    <div className="dashboard-shell relative isolate flex h-dvh w-full overflow-hidden bg-bg lg-stage lg-app-shell">
      <div inert={sidebarOpen} className="lg-toast-region fixed z-[80] flex w-[min(92vw,380px)] flex-col gap-2">
        {notifications.map((n) => {
          const style = getToastStyle(n.type);
          return (
            <div
              key={n.id}
              className={`lg-toast lg-materialize rounded-[18px] border px-3.5 py-2.5 ${style.wrapper}`}
            >
              <div className="flex items-start gap-2">
                <span className="material-symbols-outlined text-[18px] leading-5">{style.icon}</span>
                <div className="min-w-0 flex-1">
                  {n.title ? <p className="text-xs font-semibold mb-0.5">{n.title}</p> : null}
                  <p className="text-xs whitespace-pre-wrap break-words">{n.message}</p>
                </div>
                {n.dismissible ? (
                  <button
                    type="button"
                    onClick={() => removeNotification(n.id)}
                    className="text-current/70 hover:text-current"
                    aria-label="Dismiss notification"
                  >
                    <span className="material-symbols-outlined text-[16px]">close</span>
                  </button>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>
      {/* Mobile sidebar overlay */}
      {sidebarOpen && (
        <div
          aria-hidden="true"
          className="fixed inset-0 z-40 bg-black/40 lg:hidden"
          onClick={closeSidebar}
        />
      )}

      <div
        id="dashboard-navigation"
        role={sidebarOpen ? "dialog" : undefined}
        aria-modal={sidebarOpen || undefined}
        aria-label={sidebarOpen ? "Navigation" : undefined}
        onKeyDown={handleDrawerKeys}
        className={`fixed inset-y-0 left-0 z-50 w-[min(19.5rem,100%)] shrink-0 px-3 pt-[calc(0.75rem+env(safe-area-inset-top))] pb-[calc(0.75rem+env(safe-area-inset-bottom))] lg:static lg:z-auto lg:block lg:w-auto lg:py-3 lg:pr-0 ${sidebarOpen ? "block" : "hidden"}`}
      >
        <Sidebar onClose={sidebarOpen ? closeSidebar : undefined} closeButtonRef={closeButtonRef} />
      </div>

      {/* Main content */}
      <main inert={sidebarOpen} className="relative isolate flex h-full min-w-0 flex-1 flex-col p-3">
        <Header menuButtonRef={menuButtonRef} menuOpen={sidebarOpen} onMenuClick={() => setSidebarOpen(true)} />
        <div className={`lg-scroll-region flex-1 custom-scrollbar ${sidebarOpen || pathname === "/dashboard/basic-chat" ? "overflow-hidden" : "overflow-y-auto"} ${pathname === "/dashboard/basic-chat" ? "flex flex-col" : "px-2 pb-8 pt-4 lg:px-4 lg:pt-5"}`}>
          <div className={`${pathname === "/dashboard/basic-chat" ? "flex-1 w-full h-full flex flex-col" : "max-w-7xl mx-auto"}`}>{children}</div>
        </div>
      </main>
    </div>
  );
}
