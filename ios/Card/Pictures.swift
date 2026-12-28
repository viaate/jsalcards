// Where the kit's files that this part compiles as its own (project-widget.yml) find the app's drawings: in the kit
// they stand in the package's bundle, here in this part's.

import Foundation

extension Bundle {
    static var module: Bundle {
        Bundle.main
    }
}
