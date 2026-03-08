import { ResourceModel, ResourceCreationAttributes } from '../models/ResourceModel';
import { ResourceState } from '../enums';

export class ResourceRepository {
  async findAll(): Promise<ResourceModel[]> {
    return ResourceModel.findAll();
  }

  async findByResourceId(resourceId: string): Promise<ResourceModel | null> {
    return ResourceModel.findByPk(resourceId);
  }

  async findByInstanceId(instanceId: string): Promise<ResourceModel | null> {
    return ResourceModel.findOne({ where: { instanceId } });
  }

  async findRunningInstanceIds(): Promise<string[]> {
    const resources = await ResourceModel.findAll({
      where: { state: ResourceState.Running },
      attributes: ['instanceId'],
    });
    return resources.map((r) => r.instanceId);
  }

  async findAllInstanceIds(): Promise<string[]> {
    const resources = await ResourceModel.findAll({
      attributes: ['instanceId'],
    });
    return resources.map((r) => r.instanceId);
  }

  async bulkCreate(data: ResourceCreationAttributes[]): Promise<ResourceModel[]> {
    return ResourceModel.bulkCreate(data, { ignoreDuplicates: true });
  }
}

export const resourceRepository = new ResourceRepository();
