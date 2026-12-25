"""For lldb: the code by which Messages decides to tell a bubble's app of its message. Read in the simulator, whose
Messages names its methods to the runtime and not to the debugger."""
import lldb

CLASS = "MSMessageExtensionBalloonLiveViewController"
NAMES = ["sendDidBecomeActiveMessage", "remoteBalloonViewControllerDidLoad:", "viewDidAppear:", "viewWillAppear:", "refreshConversationState",
         "_remoteViewDidBecomeReadyForDisplay", "_handleApplicationStateResumeFromInActive:", "_swapOutSnapshotView", "endHoldingSnapshotForReason:",
         "configureLiveViewForDisplay:", "requestSizeThatFits:presentationStyle:completionHandler:", "conversationState", "didFinishAnimatedBoundsChange",
         "viewDidLayoutSubviews", "pluginPayloadDidChangeForLiveView:", "startListeningForSnapshotRemovalStatus"]


def number(text):
    try:
        return int(text.strip().lstrip("#"), 0)
    except ValueError:
        return None


def said(target, address):
    """The selector a stub at `address` sends, or the symbol there."""
    place = lldb.SBAddress(address, target)
    name = place.symbol.name
    if name and "$" in name:
        return name
    code = target.ReadInstructions(place, 3)
    if code.GetSize() >= 2 and code[0].GetMnemonic(target) == "adrp" and code[1].GetMnemonic(target) == "ldr":
        page = number(code[0].GetOperands(target).split(",")[1])
        rest = code[1].GetOperands(target)
        off = number(rest.split("#")[1].rstrip("]")) if "#" in rest else 0
        error = lldb.SBError()
        process = target.GetProcess()
        held = process.ReadPointerFromMemory((address & ~0xFFF) + page * 4096 + off, error)
        if error.Success():
            words = process.ReadCStringFromMemory(held, 200, error)
            if error.Success() and words:
                return "stub -> " + words
    return name or ""


def __lldb_init_module(debugger, _):
    target = debugger.GetSelectedTarget()
    thread = target.GetProcess().GetThreadAtIndex(0)
    options = lldb.SBExpressionOptions()
    options.SetLanguage(lldb.eLanguageTypeObjC)
    options.SetTimeoutInMicroSeconds(20000000)
    for name in NAMES:
        found = target.EvaluateExpression(
            '(unsigned long)((void*(*)(void*, void*))class_getMethodImplementation)(((void*(*)(const char*))objc_getClass)("%s"), ((void*(*)(const char*))sel_registerName)("%s"))' % (CLASS, name), options)
        address = found.GetValueAsUnsigned() & 0xFFFFFFFFFFFF
        print("\n==== %s at %#x %s" % (name, address, found.GetError()))
        if not address:
            continue
        for line in target.ReadInstructions(lldb.SBAddress(address, target), 260):
            what, on = line.GetMnemonic(target), line.GetOperands(target)
            extra = line.GetComment(target)
            if what in ("bl", "b"):
                to = number(on.split(",")[0])
                if to:
                    extra = said(target, to) + " " + extra
            print("%#x %-6s %-28s ; %s" % (line.GetAddress().GetLoadAddress(target), what, on, extra))
            if what in ("ret", "retab"):
                break
