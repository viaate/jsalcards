// For the proof alone: the names of the methods of Messages' own classes that show an extension in a bubble.
#import <Foundation/Foundation.h>
#import <objc/runtime.h>
#import <dlfcn.h>
int main(int argc, char **argv) {
    @autoreleasepool {
        for (int at = 1; at < argc; at++) { if (!dlopen(argv[at], RTLD_NOW)) printf("no %s\n", argv[at]); }
        unsigned int count = 0;
        Class *all = objc_copyClassList(&count);
        for (unsigned int at = 0; at < count; at++) {
            NSString *name = @(class_getName(all[at]));
            if (![name containsString:@"MSMessage"] && ![name containsString:@"LiveBalloon"] && ![name containsString:@"TranscriptPlugin"]) continue;
            unsigned int methods = 0;
            Method *list = class_copyMethodList(all[at], &methods);
            printf("%s : %s (%s)\n", name.UTF8String, class_getSuperclass(all[at]) ? class_getName(class_getSuperclass(all[at])) : "-", class_getImageName(all[at]));
            for (unsigned int m = 0; m < methods; m++) printf("    %s\n", sel_getName(method_getName(list[m])));
            free(list);
        }
    }
    return 0;
}
