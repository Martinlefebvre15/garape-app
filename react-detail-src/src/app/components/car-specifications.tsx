import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Separator } from './ui/separator';

interface Specification {
  label: string;
  value: string;
}

interface CarSpecificationsProps {
  specifications: {
    general: Specification[];
    technical: Specification[];
    dimensions: Specification[];
  };
}

export function CarSpecifications({ specifications }: CarSpecificationsProps) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Spécifications techniques</CardTitle>
      </CardHeader>
      <CardContent className="space-y-6">
        {/* General */}
        <div>
          <h3 className="font-semibold mb-3 text-blue-900">Informations générales</h3>
          <div className="space-y-2">
            {specifications.general.map((spec, index) => (
              <div key={index} className="flex justify-between py-2 border-b border-gray-100">
                <span className="text-gray-600">{spec.label}</span>
                <span className="font-medium">{spec.value}</span>
              </div>
            ))}
          </div>
        </div>

        <Separator />

        {/* Technical */}
        <div>
          <h3 className="font-semibold mb-3 text-blue-900">Caractéristiques techniques</h3>
          <div className="space-y-2">
            {specifications.technical.map((spec, index) => (
              <div key={index} className="flex justify-between py-2 border-b border-gray-100">
                <span className="text-gray-600">{spec.label}</span>
                <span className="font-medium">{spec.value}</span>
              </div>
            ))}
          </div>
        </div>

        <Separator />

        {/* Dimensions */}
        <div>
          <h3 className="font-semibold mb-3 text-blue-900">Dimensions</h3>
          <div className="space-y-2">
            {specifications.dimensions.map((spec, index) => (
              <div key={index} className="flex justify-between py-2 border-b border-gray-100">
                <span className="text-gray-600">{spec.label}</span>
                <span className="font-medium">{spec.value}</span>
              </div>
            ))}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
