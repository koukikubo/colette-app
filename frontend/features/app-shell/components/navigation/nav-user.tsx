"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { AppearanceSettingsDialog } from "@/features/appearance/AppearanceSettingsDialog";

import {
  Avatar,
  AvatarFallback,
  // AvatarImage,
} from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  // DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  // DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";
import { LogoutButton } from "@/features/staff-auth/components/session/LogoutButton";
import {
  EllipsisVerticalIcon,
  // CircleUserRoundIcon,
  // CreditCardIcon,
  // BellIcon,
  LogOutIcon,
  UserRoundIcon,
  PaletteIcon,
} from "lucide-react";
import { CurrentStaffDisplay } from "../../../staff-auth/components/session/CurrentStaffDisplay";

export function NavUser() {
  const { isMobile } = useSidebar();
  const [appearanceOpen, setAppearanceOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <SidebarMenuButton
              ref={triggerRef}
              size="lg"
              className="data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground"
            >
              <Avatar className="h-8 w-8 rounded-lg grayscale">
                <AvatarFallback className="rounded-lg">
                  <UserRoundIcon aria-hidden="true" className="size-4" />
                </AvatarFallback>
              </Avatar>
              <div className="grid flex-1 text-left text-sm leading-tight">
                <span className="truncate font-medium">
                  <CurrentStaffDisplay />
                </span>
              </div>
              <EllipsisVerticalIcon className="ml-auto size-4" />
            </SidebarMenuButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            className="w-(--radix-dropdown-menu-trigger-width) min-w-56 rounded-lg"
            side={isMobile ? "bottom" : "right"}
            align="end"
            sideOffset={4}
          >
            <DropdownMenuLabel className="p-0 font-normal">
              <div className="flex items-center gap-2 px-1 py-1.5 text-left text-sm">
                <Avatar className="h-8 w-8 rounded-lg">
                  <AvatarFallback className="rounded-lg">
                    <UserRoundIcon aria-hidden="true" className="size-4" />
                  </AvatarFallback>
                </Avatar>
                <div className="grid flex-1 text-left text-sm leading-tight">
                  <span className="truncate font-medium">
                    <CurrentStaffDisplay />
                  </span>
                </div>
              </div>
            </DropdownMenuLabel>
            {/* <DropdownMenuSeparator /> */}
            {/* <DropdownMenuGroup> */}
            {/* <DropdownMenuItem>
                <CircleUserRoundIcon />
                Account
              </DropdownMenuItem>
              <DropdownMenuItem>
                <CreditCardIcon />
                Billing
              </DropdownMenuItem>
              <DropdownMenuItem>
                <BellIcon />
                Notifications
              </DropdownMenuItem> */}
            {/* </DropdownMenuGroup> */}
            {/* <DropdownMenuSeparator /> */}
            <DropdownMenuItem onSelect={() => setAppearanceOpen(true)}>
              <PaletteIcon aria-hidden="true" />
              表示設定
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <Link href="/account/password">パスワード変更</Link>
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={(event) => event.preventDefault()}>
              <LogOutIcon />
              <LogoutButton />
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <AppearanceSettingsDialog
          open={appearanceOpen}
          onOpenChange={setAppearanceOpen}
          returnFocusTo={triggerRef}
        />
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
