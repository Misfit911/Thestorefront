export type ElectronicsDepartment = {
  id: string;
  name: string;
  listing: "product" | "service";
  categories: { id: string; name: string }[];
};

function department(id: string, name: string, categories: string[], listing: "product" | "service"): ElectronicsDepartment {
  return {
    id,
    name,
    listing,
    categories: categories.map((categoryName) => ({
      id: `${id}-${categoryName.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "")}`,
      name: categoryName,
    })),
  };
}

export const ELECTRONICS_DEPARTMENTS: ElectronicsDepartment[] = [
  department("electronics-smartphones", "Smartphones", ["Android Phones", "iPhones", "Feature Phones", "Foldable Phones", "Refurbished Phones"], "product"),
  department("electronics-tablets", "Tablets and E-readers", ["Android Tablets", "iPads", "E-readers", "Drawing Tablets"], "product"),
  department("electronics-laptops", "Laptops and Computers", ["Windows Laptops", "MacBooks", "Desktop PCs", "All-in-One PCs", "Mini PCs"], "product"),
  department("electronics-components", "Computer Components", ["Processors", "Graphics Cards", "Motherboards", "RAM", "Storage Drives", "Power Supplies"], "product"),
  department("electronics-computer-accessories", "Computer Accessories", ["Keyboards", "Mice", "Mousepads", "Webcams", "Laptop Stands", "USB Hubs"], "product"),
  department("electronics-phone-accessories", "Phone Accessories", ["Phone Cases", "Screen Protectors", "Phone Holders", "Camera Lenses", "Styluses"], "product"),
  department("electronics-chargers", "Chargers and Power", ["Wall Chargers", "Wireless Chargers", "Charging Cables", "Power Banks", "Adapters"], "product"),
  department("electronics-audio", "Audio and Headphones", ["Earbuds", "Headphones", "Speakers", "Soundbars", "Microphones"], "product"),
  department("electronics-displays", "Television and Displays", ["Smart TVs", "LED TVs", "OLED TVs", "Monitors", "Projectors"], "product"),
  department("electronics-gaming", "Gaming", ["Gaming Consoles", "Controllers", "Gaming Headsets", "Gaming Keyboards", "Gaming Accessories"], "product"),
  department("electronics-cameras", "Cameras and Photography", ["Digital Cameras", "DSLR Cameras", "Mirrorless Cameras", "Lenses", "Tripods", "Camera Accessories"], "product"),
  department("electronics-wearables", "Smartwatches and Wearables", ["Smartwatches", "Fitness Trackers", "Smart Rings", "Watch Accessories"], "product"),
  department("electronics-smart-home", "Smart Home and Security", ["Smart Speakers", "Smart Lights", "Smart Plugs", "CCTV Cameras", "Smart Doorbells", "Security Systems"], "product"),
  department("electronics-networking", "Networking and Connectivity", ["Routers", "Modems", "Wi-Fi Extenders", "Network Switches", "Ethernet Cables"], "product"),
  department("electronics-storage", "Storage and Memory", ["USB Flash Drives", "Memory Cards", "External Hard Drives", "SSDs", "NAS Storage"], "product"),
  department("electronics-printers", "Printers and Office Electronics", ["Printers", "Scanners", "Ink Cartridges", "Toners", "Label Printers"], "product"),
  department("electronics-appliances", "Home Appliances", ["Refrigerators", "Washing Machines", "Microwaves", "Air Conditioners", "Fans", "Vacuum Cleaners"], "product"),
  department("electronics-diy", "Electronic Components and DIY", ["Circuit Boards", "Sensors", "Electronic Kits", "Connectors", "Soldering Accessories"], "product"),
  department("electronics-batteries", "Batteries and Power Solutions", ["Rechargeable Batteries", "Disposable Batteries", "UPS Systems", "Inverters", "Solar Power Accessories"], "product"),
  department("electronics-drones", "Drones and Robotics", ["Consumer Drones", "Educational Robots", "Robotic Kits", "Drone Accessories"], "product"),
  department("electronics-phone-repairs", "Phone Repairs", ["Screen Replacement", "Battery Replacement", "Charging Port Repair", "Camera Repair", "Speaker Repair", "Button Repair"], "service"),
  department("electronics-tablet-repairs", "Tablet Repairs", ["Screen Repair", "Battery Replacement", "Charging Port Repair", "Software Troubleshooting"], "service"),
  department("electronics-laptop-repairs", "Laptop and Computer Repairs", ["Screen Replacement", "Keyboard Repair", "Battery Replacement", "Hardware Diagnosis", "Component Replacement"], "service"),
  department("electronics-desktop-services", "Desktop and PC Services", ["PC Troubleshooting", "Hardware Upgrades", "Custom PC Building", "Component Installation"], "service"),
  department("electronics-software", "Software and Technical Support", ["Operating System Installation", "Software Installation", "Virus Removal", "Data Recovery", "System Optimisation"], "service"),
  department("electronics-data", "Data Transfer and Recovery", ["Phone-to-Phone Transfer", "Computer Data Migration", "Backup Restoration", "Data Recovery Assessment"], "service"),
  department("electronics-installation", "Electronics Installation", ["TV Mounting", "CCTV Installation", "Smart Home Setup", "Networking Installation", "Printer Setup"], "service"),
  department("electronics-maintenance", "Device Maintenance", ["Laptop Cleaning", "Console Cleaning", "Thermal Maintenance", "General Device Inspection"], "service"),
  department("electronics-trade-in", "Trade-in and Buyback", ["Phone Trade-in", "Tablet Trade-in", "Laptop Trade-in", "Console Trade-in", "Device Valuation"], "service"),
  department("electronics-unlocking", "Device Unlocking and Configuration", ["Network Compatibility Checks", "Device Setup", "Account Configuration", "Device Activation Assistance"], "service"),
];

export type ServiceField = { key: string; label: string; multiline?: boolean; photos?: boolean };

const repair = [
  { key: "deviceType", label: "Device type" },
  { key: "repair", label: "Repair" },
  { key: "model", label: "Model" },
  { key: "problem", label: "Problem", multiline: true },
];

export const SERVICE_FIELDS: Record<string, ServiceField[]> = {
  "electronics-phone-repairs": repair,
  "electronics-tablet-repairs": repair,
  "electronics-laptop-repairs": repair,
  "electronics-desktop-services": [
    { key: "service", label: "Service" },
    { key: "specs", label: "Current specs", multiline: true },
    { key: "request", label: "What they want done", multiline: true },
  ],
  "electronics-software": [
    { key: "device", label: "Device" },
    { key: "system", label: "Operating system" },
    { key: "issue", label: "Issue", multiline: true },
  ],
  "electronics-data": [
    { key: "source", label: "Source device" },
    { key: "goal", label: "What should be recovered or moved", multiline: true },
    { key: "description", label: "Description", multiline: true },
  ],
  "electronics-installation": [
    { key: "service", label: "Service" },
    { key: "location", label: "Location" },
    { key: "time", label: "Preferred time" },
  ],
  "electronics-maintenance": [
    { key: "deviceType", label: "Device type" },
    { key: "model", label: "Model" },
    { key: "request", label: "What they want done", multiline: true },
  ],
  "electronics-trade-in": [
    { key: "deviceType", label: "Device type" },
    { key: "model", label: "Model" },
    { key: "storage", label: "Storage" },
    { key: "condition", label: "Condition" },
    { key: "accessories", label: "Accessories included" },
    { key: "photos", label: "Photos of the device", photos: true },
  ],
  "electronics-unlocking": [
    { key: "deviceType", label: "Device type" },
    { key: "model", label: "Model" },
    { key: "request", label: "What they need done", multiline: true },
  ],
};

export function serviceFieldsFor(sourceId: string): ServiceField[] {
  if (SERVICE_FIELDS[sourceId]) return SERVICE_FIELDS[sourceId];
  const parent = ELECTRONICS_DEPARTMENTS.find((department) => sourceId.startsWith(`${department.id}-`) || sourceId === department.id);
  return parent ? SERVICE_FIELDS[parent.id] ?? [] : [];
}
