import { Code2, Play, Loader2, PenTool, Layout, Share2, Settings, Users, Copy, Link, LogOut } from "lucide-react"
import { LanguageDropdown } from "./LanguageDropDown"
import { Button } from "./ui/button"
import { IconButton } from "./ui/icon-button"
import { TabsList, TabsTrigger } from "./ui/tabs"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "./ui/dropdown-menu"

interface CodeEditorHeaderProps {
  language: string
  onLanguageChange: (language: string) => void
  onSubmit: () => void
  isLoading: boolean
  currentButtonState: string
  activeView: "editor" | "whiteboard"
  onViewChange: (view: "editor" | "whiteboard") => void
  participantCount: number
  onShare: () => void
  onCopyRoomId: () => void
  onExitRoom: () => void
}

export const CodeEditorHeader = ({
  language,
  onLanguageChange,
  onSubmit,
  isLoading,
  currentButtonState,
  activeView,
  onViewChange,
  participantCount,
  onShare,
  onCopyRoomId,
  onExitRoom,
}: CodeEditorHeaderProps) => {
  const runLabel = isLoading
    ? currentButtonState === "Submitting..." ? "Building..." : currentButtonState === "Compiling..." ? "Executing..." : currentButtonState
    : "Run"

  return (
    <header className="mb-2.5 flex min-h-12 items-center gap-3 border-b border-border px-1 py-2">
      <div className="flex min-w-0 items-center gap-3">
        <div className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-sm shadow-primary/20">
          <Code2 className="size-4" />
        </div>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold tracking-tight text-foreground">CodeCanvas</p>
          <p className="hidden text-[11px] text-muted-foreground sm:block">Collaborative workspace</p>
        </div>
      </div>

      <TabsList className="mx-auto hidden md:flex" role="tablist" aria-label="Workspace view">
        <TabsTrigger active={activeView === "editor"} onClick={() => onViewChange("editor")}>
          <Layout className="size-3.5" /> Editor
        </TabsTrigger>
        <TabsTrigger active={activeView === "whiteboard"} onClick={() => onViewChange("whiteboard")}>
          <PenTool className="size-3.5" /> Whiteboard
        </TabsTrigger>
      </TabsList>

      <div className="ml-auto flex items-center gap-2">
        <div className="hidden items-center gap-1.5 rounded-lg px-2 py-1 text-xs text-muted-foreground lg:flex">
          <Users className="size-3.5" />
          <span>{participantCount}</span>
        </div>
        <IconButton label="Copy invite link" onClick={onShare}><Share2 /></IconButton>
        <div>
          <LanguageDropdown value={language} onChange={onLanguageChange} />
        </div>
        <Button onClick={onSubmit} disabled={isLoading} type="button" size="sm" className="min-w-20">
          {isLoading ? <Loader2 className="animate-spin" /> : <Play />}
          {runLabel}
        </Button>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <IconButton label="Workspace settings" type="button">
              <Settings />
            </IconButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="end"
            sideOffset={6}
            className="min-w-[180px] border-border bg-card text-foreground"
            style={{ zIndex: 9999 }}
          >
            <DropdownMenuItem onClick={onCopyRoomId} className="cursor-pointer gap-2 text-xs">
              <Copy className="size-3.5 text-muted-foreground" />
              Copy room ID
            </DropdownMenuItem>
            <DropdownMenuItem onClick={onShare} className="cursor-pointer gap-2 text-xs">
              <Link className="size-3.5 text-muted-foreground" />
              Copy invite link
            </DropdownMenuItem>
            <DropdownMenuSeparator className="bg-border" />
            <DropdownMenuItem
              onClick={onExitRoom}
              className="cursor-pointer gap-2 text-xs text-red-400 focus:bg-red-500/15 focus:text-red-300"
            >
              <LogOut className="size-3.5" />
              Exit room
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  )
}
