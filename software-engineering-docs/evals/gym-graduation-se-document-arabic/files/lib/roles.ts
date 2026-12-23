export const can = {
  managePlans: ["OWNER"],
  registerMember: ["OWNER", "RECEPTION"],
  sellSubscription: ["OWNER", "RECEPTION"],
  checkIn: ["OWNER", "RECEPTION"],
  manageClasses: ["OWNER", "TRAINER"],
  markAttendance: ["TRAINER"],
  bookClass: ["MEMBER"],
  viewReports: ["OWNER"],
} as const;
