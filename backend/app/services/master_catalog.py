from typing import Optional, Sequence

from ..models.testdictionary import MasterCatalogParameter, MasterCatalogTest
from ..schemas.testdictionary import MasterCatalogParameterInput


def set_master_test_parameters(
    master_test: MasterCatalogTest,
    parameters: Optional[Sequence[MasterCatalogParameterInput]],
    legacy_fields: Optional[Sequence[str]],
) -> None:
    if parameters is None:
        parameters = [
            MasterCatalogParameterInput(
                name=name.strip(),
                value_type="text",
                display_order=index,
            )
            for index, name in enumerate(legacy_fields or [])
            if name.strip()
        ]

    existing = list(master_test.parameters)
    existing_by_name = {parameter.name.casefold(): parameter for parameter in existing}
    assigned: set[int] = set()
    updated = []
    for index, parameter_data in enumerate(parameters):
        parameter = existing_by_name.get(parameter_data.name.casefold())
        if parameter is None and index < len(existing) and id(existing[index]) not in assigned:
            parameter = existing[index]
        if parameter is None:
            parameter = MasterCatalogParameter()
        else:
            assigned.add(id(parameter))
        for key, value in parameter_data.model_dump().items():
            setattr(parameter, key, value)
        updated.append(parameter)

    master_test.parameters = updated
    master_test.pdf_result_fields = [parameter.name for parameter in parameters]
