import React, { useEffect, useState } from 'react';
import DefaultLayout from '../../layout/DefaultLayout';
import type { NeighborhoodInfo } from '../../components/Entity/NeighborhoodInfo';
import HeatMap from '../../components/Maps/HeatMap';
import AgravoSelector from '../../components/Forms/SelectGroup/AgravoSelector';
import YearSelector from '../../components/Forms/SelectGroup/YearSelector';
import { mountNeighborhoodData } from '../../service/components/NeighborhoodInfoTable';
import getApiData from '../../service/api/fetchApiData';

const App: React.FC = () => {
  const [affectedNeighborhoods, setAffectedNeighborhoods] = useState<NeighborhoodInfo[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [minYear, setMinYear] = useState<number | undefined>(undefined);

  const [agravoSelected, setAgravoSelected] = useState<string>(() => {
    const saved = localStorage.getItem('agravoSelected') || 'dengue';
    return ['zika', 'chikungunya'].includes(saved) ? saved : 'dengue';
  });

  const [yearSelected, setYearSelected] = useState<string>(() => {
    return localStorage.getItem('yearSelected') || new Date().getFullYear().toString();
  });

  useEffect(() => {
    getApiData('/notifications/min-year')
      .then(data => {
        if (data == null) return;

        setMinYear(data);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    let active = true;
    getApiData('/notifications/latest-date')
      .then(data => {
        const latestDate = data?.[agravoSelected];
        const latestYear = Number(latestDate?.split('/')[2]);

        if (active && Number.isInteger(latestYear)) {
          setYearSelected(String(latestYear));
        }
      })
      .catch(() => {});
    return () => { active = false; };
  }, [agravoSelected]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    mountNeighborhoodData(
      (rows: NeighborhoodInfo[]) => {
        if (active) setAffectedNeighborhoods(rows);
      },
      yearSelected,
      agravoSelected,
    )
      .then(() => {
        if (!active) return;
        localStorage.setItem('yearSelected', yearSelected);
        localStorage.setItem('agravoSelected', agravoSelected);
      })
      .catch(() => {
        if (!active) return;
        setError('Erro ao carregar dados dos bairros. Tente novamente.');
        setAffectedNeighborhoods([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [yearSelected, agravoSelected]);

  return (
    <DefaultLayout>
      <div className='flex flex-wrap items-center justify-end gap-x-2'>
        <YearSelector
          yearSelected={yearSelected}
          setYearSelected={setYearSelected}
          minYear={minYear}
        />
        <AgravoSelector
          agravoSelected={agravoSelected}
          setAgravoSelected={setAgravoSelected}
        />
      </div>

      <div>
        <h1 className="mb-4 text-xl font-semibold text-black dark:text-white">Mapa de Calor de Mossoró</h1>
        
        {loading && (
          <div className="text-center py-8">
            <p className="text-lg">Carregando dados...</p>
          </div>
        )}

        {error && (
          <div className="bg-red-100 border border-red-400 text-red-700 px-4 py-3 rounded mb-4">
            <p>{error}</p>
          </div>
        )}

        {!loading && !error && affectedNeighborhoods.length === 0 && (
          <div className="text-center py-8">
            <p className="text-lg">Nenhum dado disponível para exibição</p>
          </div>
        )}

        {!loading && !error && (
          <HeatMap key={`${yearSelected}-${agravoSelected}`} data={affectedNeighborhoods} />
        )}
      </div>
    </DefaultLayout>
  );
};

export default App;
