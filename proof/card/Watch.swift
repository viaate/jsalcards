// For the proof alone: writes down which of the calls Messages can make on an extension arrive, and what is where when
// a bubble stays empty.

import Foundation
import Messages
import ObjectiveC

enum Watch {
    private static var isOn = false

    static func state(_ controller: MSMessagesAppViewController) {
        func get(_ from: AnyObject?, _ key: String) -> AnyObject? {
            guard let from, from.responds(to: NSSelectorFromString(key)) else { return nil }
            return from.perform(NSSelectorFromString(key))?.takeUnretainedValue()
        }
        let context = get(controller, "appContext")
        for held in [context, controller.extensionContext, get(context, "containingContext")] {
            NSLog("%@", "PROOFTRACE state \(String(describing: held)) chat \(String(describing: get(held, "activeConversation"))) host \(String(describing: get(held, "hostContext"))) shows \(String(describing: get(held, "viewController")))")
        }
    }

    static func start(_ controller: MSMessagesAppViewController) {
        guard !isOn else { return }
        isOn = true
        NSLog("%@", "PROOFTRACE inputs \(controller.extensionContext?.inputItems ?? []) context \(String(describing: controller.extensionContext))")
        for name in ["_MSMessageAppContext", "_MSMessageAppExtensionContext", "MSMessagesAppViewController"] {
            guard let type: AnyClass = NSClassFromString(name) else {
                NSLog("%@", "PROOFTRACE no class \(name)")
                continue
            }
            var count: UInt32 = 0
            guard let methods = class_copyMethodList(type, &count) else { continue }
            let all = (0 ..< Int(count)).map { NSStringFromSelector(method_getName(methods[$0])) }.sorted()
            for at in stride(from: 0, to: all.count, by: 12) {
                NSLog("%@", "PROOFTRACE has \(name): \(all[at ..< min(at + 12, all.count)].joined(separator: " "))")
            }
            for at in 0 ..< Int(count) {
                let method = methods[at]
                let said = NSStringFromSelector(method_getName(method))
                let parts = said.filter { $0 == ":" }.count
                guard ["_becomeActive", "_conversationDidChange", "_prepareForPresentation", "_presentationWill", "_presentationDid", "_remoteViewDid", "_resignActive", "_requestContentSize",
                       "setActiveConversation", "setReadyForDisplay", "contentDidLoad", "_handlePrincipal", "_hostDid"].contains(where: said.hasPrefix),
                      String(cString: method_getTypeEncoding(method)!).hasPrefix("v"), parts <= 3 else { continue }
                let before = method_getImplementation(method)
                let selector = method_getName(method)
                let block: @convention(block) (AnyObject, UnsafeRawPointer?, UnsafeRawPointer?, UnsafeRawPointer?) -> Void = { me, one, two, three in
                    typealias Call = @convention(c) (AnyObject, Selector, UnsafeRawPointer?, UnsafeRawPointer?, UnsafeRawPointer?) -> Void
                    var with = ""
                    if parts > 0, said.contains("onversation"), let one {
                        with = String(describing: Unmanaged<AnyObject>.fromOpaque(one).takeUnretainedValue()).prefix(500).description
                    }
                    NSLog("%@", "PROOFTRACE call \(name) \(said) on \(ObjectIdentifier(me).hashValue % 9973) \(with)")
                    unsafeBitCast(before, to: Call.self)(me, selector, one, two, three)
                }
                method_setImplementation(method, imp_implementationWithBlock(block))
            }
            free(methods)
        }
    }
}
