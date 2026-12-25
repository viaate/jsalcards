import Foundation

// The words the site reads school, district and place names by (web/src/text/names.ts, and its
// states by the first two digits of a school's id, web/src/text/school-names.ts), copied table
// for table: WrittenName.swift holds the rules. None is shown as it stands but as part of a
// school's name. Held to the site by the golden family written-names.json (WrittenNameTests).

enum NameTables {
    /// A list of capital words, written with a space between them.
    private static func words(_ list: String) -> Set<String> {
        return Set(list.split(separator: " ").map { String($0) })
    }

    /// Acronyms with a vowel, kept in capitals (`ACRONYMS`).
    static let acronyms = words(
        "ALC AME CTE DAEP DAR DBA ES ESD IB IDEA IES IHS IMS IS ISD JJAEP KIPP NYC ROTC JROTC SDA STEAM STEM "
            + "USA USD YMCA YWCA"
    )
    /// Short forms with no vowel that are words, not acronyms (`SHORT_FORMS`).
    static let shortForms = words("BLVD CH CNTR CTR DR DRS FT HTRS JR KDGN LRN LRNG LTD MC MT MTN RCH RD SCH SCHL SCHS SGT SR ST STS WM")
    /// Lower case after the first word (`SMALL_WORDS`).
    static let smallWords = words("AND AT FOR IN OF ON THE TO")
    /// Endings after a number (`ORDINALS`).
    static let ordinals = words("ST ND RD TH")
    /// Words that mean school (`SCHOOL_WORDS`).
    static let schoolWords = words("SCH SCHL SCHOOL")
    /// Words El is Elementary before (`EL_BEFORE`).
    static let elBefore = words("SCH SCHL SCHOOL MS HS JH MIDDLE PRIMARY")
    /// Words El is a name after (`EL_AS_NAME`).
    static let elAsName = words("BET BETH")
    /// Words for high school (`HIGH_WORDS`).
    static let highWords = words("HIGH HI HS")
    /// Words Jr is Junior before (`GRADE_LEVEL_AFTER`).
    static let gradeLevelAfter = words("HIGH HI HS SR SENIOR")
    /// Words Hi is High after (`HI_AFTER`).
    static let hiAfter = words("JR SR JUNIOR SENIOR")
    /// Words Cons is Consolidated before (`SCHOOL_KIND`).
    static let schoolKind = words(
        "SCH SCHL SCHOOL SCHS SCHLS SCHOOLS ELEM ELEMENTARY MIDDLE HIGH GRADE SD DIST DISTRICT ISD H HS HSD "
            + "EL D"
    )
    /// Words Cons is Consolidated after (`CONSOLIDATED_AFTER`).
    static let consolidatedAfter = words("COMM COM COMMUNITY COUNTY CO")
    /// Words Ed is Education after (`EDUCATION_AFTER`).
    static let educationAfter = words(
        "SP SPEC SPECL SPECIAL ALT ALTERNATIVE ADULT COMM COM COMMUNITY CAREER VOC VOCATIONAL CONTINUING "
            + "GENERAL PHYSICAL"
    )
    /// Words Ed is Education before (`EDUCATION_BEFORE`).
    static let educationBefore = words("CTR CNTR CENTER PROG PROGRAM PRG PGM COOP SERVICES")
    /// Words Sp and Spec are Special before (`SPECIAL_BEFORE`).
    static let specialBefore = words("ED EDUC EDUCATION SERV SERVICES SRVS SRVCS")
    /// Words Mid is Middle before (`MIDDLE_BEFORE`).
    static let middleBefore = words("SCH SCHL SCHOOL HIGH AND A B SCI SCIENCE ACAD ACADEMY CHARTER MAGNET")
    /// Words Sec is Secondary before (`SECONDARY_BEFORE`).
    static let secondaryBefore = words("SCH SCHL SCHOOL CAREER CENTER CTR")
    /// Words Corr is Correctional before (`FACILITY_WORDS`).
    static let facilityWords = words("C CENTER CENTR CENT CTR FACIL FACILITY INST INSTITUTION")
    /// Words Cent is Center after (`CENTER_AFTER`).
    static let centerAfter = words("CAREER CORR CORRECTIONAL EDUCATION LEARNING TECHNICAL VOC VOCATIONAL")
    /// Words Mt is not Mount before (`MOUNT_NOT_BEFORE`).
    static let mountNotBefore = words("VIEW VALLEY SCH SCHL SCHOOL SCHS")
    /// Words Alter is Alternative before (`ALTERNATIVE_BEFORE`).
    static let alternativeBefore = words("ED EDUC EDUCATION CTR CNTR CENTER PROG PROGRAM PGM H HS SCH SCHL SCHOOL")
    /// Words of a school's level (`LEVEL_WORDS`).
    static let levelWords = words("SCH SCHL SCHOOL EL ELEM ELEMENTARY ES MS HS MIDDLE HIGH")
    /// Words Sc is School after (`SCHOOL_AFTER`).
    static let schoolAfter = words("HIGH ELEMENTARY ELEM MIDDLE")
    /// Words Kind is Kindergarten before (`KINDERGARTEN_BEFORE`).
    static let kindergartenBefore = words("CTR CNTR CENTER")
    /// Words Treat is Treatment before (`TREATMENT_BEFORE`).
    static let treatmentBefore = words("FAC FACIL FACILITY CTR CNTR CENTER")
    /// Words Gr is Grade after (`ORDINAL_WORDS`).
    static let ordinalWords = words("SIXTH SEVENTH EIGHTH NINTH TENTH")
    /// Words Col is College before (`COLLEGE_BEFORE`).
    static let collegeBefore = words("PREP PREPARATORY")
    /// Words Pri is not Primary before (`NOT_PRIMARY_BEFORE`).
    static let notPrimaryBefore = words("PROGRAM PROG PGM PRG")
    /// Words Det is Detention after (`DETENTION_AFTER`).
    static let detentionAfter = words("JUVENILE JUV JVNL")
    /// Words Pub is Public before (`PUBLIC_BEFORE`).
    static let publicBefore = words("SCH SCHL SCHOOL SCHS SCHLS SCHOOLS CHTR CHARTER")
    /// Words Comm is not Community before (`NOT_COMMUNITY_BEFORE`).
    static let notCommunityBefore = words("ARTS ART")

    /// Shortenings spelled out wherever they stand, in any case (`ALWAYS`).
    static let always: [String: String] = [
        "SCH": "School",
        "SCHL": "School",
        "SCHS": "Schools",
        "SCHLS": "Schools",
        "ELEM": "Elementary",
        "ACAD": "Academy",
        "CTR": "Center",
        "CNTR": "Center",
        "CHTR": "Charter",
        "INTRMD": "Intermediate",
        "LRNG": "Learning",
        "HTS": "Heights",
        "HGTS": "Heights",
        "TWP": "Township",
        "VOC": "Vocational",
        "EDUC": "Education",
        "EDU": "Education",
        "DIST": "District",
        "DST": "District",
        "PGM": "Program",
        "PRG": "Program",
        "PRGM": "Program",
        "PROG": "Program",
        "ALT": "Alternative",
        "COOP": "Cooperative",
        "INTL": "International",
        "ENGR": "Engineering",
        "UNIV": "University",
        "HOSP": "Hospital",
        "MTN": "Mountain",
        "INST": "Institute",
        "LRN": "Learning",
        "LRNING": "Learning",
        "DEPT": "Department",
        "DIAG": "Diagnostic",
        "CNTY": "County",
        "CHRTR": "Charter",
        "ACD": "Academy",
        "ACDY": "Academy",
        "KDGN": "Kindergarten",
        "KDG": "Kindergarten",
        "INTERMED": "Intermediate",
        "INTERM": "Intermediate",
        "RECEP": "Reception",
        "RECEPT": "Reception",
        "CONG": "Congregation",
        "TRMNT": "Treatment",
        "TRTMT": "Treatment",
        "REGNL": "Regional",
        "REGL": "Regional",
        "RGNL": "Regional",
        "COMMUN": "Community",
        "BLDG": "Building",
        "CMPS": "Campus",
        "EXCEP": "Exceptional",
        "SPECL": "Special",
        "JUV": "Juvenile",
        "JVNL": "Juvenile",
        "FACIL": "Facility",
        "MDLE": "Middle",
        "JRSR": "Junior-Senior",
        "CENTR": "Center",
        "LDRSHP": "Leadership",
        "SCI": "Science",
        "SCIS": "Sciences",
        "DEV": "Development",
        "ENV": "Environmental",
        "HMN": "Humanities",
        "EGNG": "Engineering",
        "APPL": "Applied",
        "ACADS": "Academies",
        "CHRTRS": "Charters",
        "CHRT": "Charter",
        "SRVS": "Services",
        "SRVCS": "Services",
        "SPCL": "Special",
        "BLND": "Blind",
        "IMPRD": "Impaired",
        "CLTRL": "Cultural",
        "CNTRL": "Central",
        "FRACTNL": "Fractional",
        "HNTNGTN": "Huntington",
        "TWNSHP": "Township",
        "HGHT": "Heights",
        "HBR": "Harbor",
        "JNT": "Joint",
        "NTH": "North",
        "CMP": "Campus",
        "SYS": "System",
        "PRIV": "Private",
        "VIRT": "Virtual",
        "PRGS": "Programs",
        "STDY": "Study",
        "LK": "Lake",
    ]

    /// State codes that are also words, names or other shortenings, never spelled out as their
    /// states (`STATE_NAMES` leaves them out).
    static let codesLeftAsWritten = words("AL CO DC DE HI ID IN LA MA ME MS OH OK OR")

    /// The states by the first two digits of a public school's id (`STATE_BY_FIPS`).
    static let stateByStart: [String: String] = [
        "01": "AL", "04": "AZ", "05": "AR", "06": "CA", "08": "CO", "09": "CT",
        "10": "DE", "11": "DC", "12": "FL", "13": "GA", "16": "ID", "17": "IL",
        "18": "IN", "19": "IA", "20": "KS", "21": "KY", "22": "LA", "23": "ME",
        "24": "MD", "25": "MA", "26": "MI", "27": "MN", "28": "MS", "29": "MO",
        "30": "MT", "31": "NE", "32": "NV", "33": "NH", "34": "NJ", "35": "NM",
        "36": "NY", "37": "NC", "38": "ND", "39": "OH", "40": "OK", "41": "OR",
        "42": "PA", "44": "RI", "45": "SC", "46": "SD", "47": "TN", "48": "TX",
        "49": "UT", "50": "VT", "51": "VA", "53": "WA", "54": "WV", "55": "WI",
        "56": "WY",
    ]
}
