import { Card, CardContent, CardHeader, CardTitle } from './ui/card';

interface Specification {
  label: string;
  value: string;
}

interface CarSpecificationsCompactProps {
  specifications: {
    general: Specification[];
    technical: Specification[];
    dimensions: Specification[];
  };
}

export function CarSpecificationsCompact({ specifications }: CarSpecificationsCompactProps) {
  const allSpecs = [
    ...specifications.general,
    ...specifications.technical,
    ...specifications.dimensions,
  ];

  return (
    <Card>
      <CardHeader className="pb-4">
        <CardTitle className="text-lg">Détails techniques</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="grid grid-cols-2 gap-x-6 gap-y-3">
          {allSpecs.map((spec, index) => (
            <div key={index} className="space-y-1">
              <div className="text-xs text-blue-600">{spec.label}</div>
              <div className="text-sm font-medium text-gray-900">{spec.value}</div>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
