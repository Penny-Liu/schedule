import {SPECIAL_ROLES,SYSTEM_OFF,StationDefault} from "../../types";

export const getStationStyle = (station: string) => {
    if (station.includes("MR"))
      return "bg-orange-50 text-orange-800 border-orange-300";
    if (station.includes("US"))
      return "bg-[#CEFFCE] text-black border-[#62e062]";
    if (station.includes("CT")) return "bg-sky-50 text-sky-800 border-sky-300";
    if (station.includes("場控"))
      return "bg-[#FFFFAA] text-red-700 border-red-300";
    if (station.includes("遠班") || station.includes("遠距"))
      return "bg-fuchsia-50 text-fuchsia-800 border-fuchsia-300";
    if (station.includes("BMD") || station.includes("DX"))
      return "bg-blue-50 text-blue-800 border-blue-300";
    if (station.includes("大直"))
      return "bg-violet-50 text-violet-800 border-violet-300";
    if (station.includes("技術支援"))
      return "bg-[#FFED97] text-[#844200] border-[#EAC100]	";
    if (station.includes("行政"))
      return "bg-slate-100 text-slate-700 border-slate-300";
    if (station.includes("未分配"))
      return "bg-white text-gray-400 border-dashed border-gray-300";
    if (station.includes("休假"))
      return "bg-slate-100 text-slate-400 border-slate-200";
    return "bg-teal-50 text-teal-800 border-teal-200";
  };

export const getStationChipStyle = (name: string) => {
    if (Object.values(SPECIAL_ROLES).includes(name)) {
      if (name === SPECIAL_ROLES.OPENING)
        return "bg-blue-100 text-blue-900 border-blue-200";
      if (name === SPECIAL_ROLES.LATE)
        return "bg-amber-100 text-amber-900 border-amber-200";
      if (name === SPECIAL_ROLES.ASSIST)
        return "bg-emerald-100 text-emerald-900 border-emerald-200";
      if (name === SPECIAL_ROLES.SCHEDULER)
        return "bg-red-100 text-red-900 border-red-200";
      return "bg-purple-100 text-purple-800 border-purple-200";
    }

    if (name === SYSTEM_OFF)
      return "bg-slate-100 text-slate-400 border-slate-200";
    if (name === StationDefault.UNASSIGNED)
      return "bg-white text-gray-400 border-dashed border-gray-300";

    if (name.includes("MR"))
      return "bg-orange-100 text-orange-900 border-orange-200";
    if (name.includes("US")) return "bg-[#CEFFCE] text-black border-[#62e062]";
    if (name.includes("CT")) return "bg-sky-50 text-sky-800 border-sky-300";
    if (name.includes("場控"))
      return "bg-[#FFFFAA] text-red-900 border-red-200";
    if (name.includes("遠"))
      return "bg-fuchsia-100 text-fuchsia-900 border-fuchsia-200";
    if (name.includes("BMD")) return "bg-blue-50 text-blue-800 border-blue-300";
    if (name.includes("大直"))
      return "bg-violet-50 text-violet-800 border-violet-300";
    if (name.includes("技術支援"))
      return "bg-[#FFED97] text-[#844200] border-[#EAC100]";
    if (name.includes("行政"))
      return "bg-slate-200 text-slate-800 border-slate-300";

    return "bg-teal-100 text-teal-900 border-teal-200"; // Default
  };
